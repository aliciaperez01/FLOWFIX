import "server-only";

import sharp from "sharp";

import { MAX_PHOTO_BYTES, MAX_PHOTO_PIXELS, MAX_PHOTO_SIDE } from "./constants";
import { containsMarkup, detectImageFormat } from "./signature";

export type PhotoRejection = "empty" | "too_large" | "not_image" | "too_many_pixels";

export type ProcessedPhoto = { data: Buffer; width: number; height: number; size: number };

export type ProcessResult = { ok: true; photo: ProcessedPhoto } | { ok: false; reason: PhotoRejection };

/*
 * Valida y recodifica una foto (RN-11, ARCHITECTURE §4 capas 2 y 3):
 * tamaño ≤ 8 MB, firma JPEG/PNG/WebP, sin documentos incrustados, formato
 * confirmado por el decodificador, ≤ 40 MP. Después se gira según EXIF, se
 * reduce a ≤ 2048 px y se exporta a WebP nuevo sin metadatos (sharp no copia
 * EXIF/GPS/XMP/ICC salvo que se pida). No se guarda ningún byte original.
 */
export async function processPhoto(input: Uint8Array): Promise<ProcessResult> {
  if (input.byteLength === 0) return { ok: false, reason: "empty" };
  if (input.byteLength > MAX_PHOTO_BYTES) return { ok: false, reason: "too_large" };

  const format = detectImageFormat(input);
  if (!format || containsMarkup(input)) return { ok: false, reason: "not_image" };

  const options = { limitInputPixels: MAX_PHOTO_PIXELS, failOn: "error" as const, pages: 1 };

  let width: number | undefined;
  let height: number | undefined;
  try {
    const meta = await sharp(input, options).metadata();
    // El decodificador debe confirmar el formato de la firma (descarta SVG, TIFF, etc.).
    if (meta.format !== format) return { ok: false, reason: "not_image" };
    width = meta.width;
    height = meta.height;
  } catch (error) {
    // sharp lee las dimensiones de la cabecera y rechaza ya aquí si superan limitInputPixels.
    return { ok: false, reason: isPixelLimitError(error) ? "too_many_pixels" : "not_image" };
  }
  if (!width || !height) return { ok: false, reason: "not_image" };
  if (width * height > MAX_PHOTO_PIXELS) return { ok: false, reason: "too_many_pixels" };

  try {
    const { data, info } = await sharp(input, options)
      .autoOrient()
      .resize({ width: MAX_PHOTO_SIDE, height: MAX_PHOTO_SIDE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    return { ok: true, photo: { data, width: info.width, height: info.height, size: info.size } };
  } catch (error) {
    // limitInputPixels también salta aquí si la cabecera mentía.
    return { ok: false, reason: isPixelLimitError(error) ? "too_many_pixels" : "not_image" };
  }
}

function isPixelLimitError(error: unknown): boolean {
  return error instanceof Error && /pixel limit/i.test(error.message);
}
