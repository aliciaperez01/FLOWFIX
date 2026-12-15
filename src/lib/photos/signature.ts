/*
 * Tipo real de la imagen por su firma de bytes (RN-11, ARCHITECTURE §4 capa 2).
 * Nunca se mira el nombre ni el Content-Type: solo JPEG, PNG y WebP.
 * Funciones puras (sin dependencias) para poder probarlas en unitarios.
 */
export type PhotoFormat = "jpeg" | "png" | "webp";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((byte, i) => bytes[offset + i] === byte);
}

function ascii(text: string): number[] {
  return Array.from(text, (char) => char.charCodeAt(0));
}

export function detectImageFormat(bytes: Uint8Array): PhotoFormat | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(bytes, PNG_SIGNATURE)) return "png";
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return "webp";
  return null;
}

/*
 * Marcas de documentos activos (HTML, SVG, scripts, PHP) en cualquier parte del
 * archivo: detecta polyglots (una imagen válida con un documento incrustado).
 * Comparación sin distinguir mayúsculas; marcas de ≥ 5 bytes para que los datos
 * comprimidos de una foto normal no coincidan por azar.
 */
const MARKUP_MARKERS = ["<html", "<script", "<svg", "<?php", "<!doctype", "<iframe", "<body", "javascript:"];

export function containsMarkup(bytes: Uint8Array): boolean {
  const markers = MARKUP_MARKERS.map(ascii);
  for (let i = 0; i < bytes.length; i++) {
    // Solo se compara donde empieza una marca: '<' o 'j'/'J'.
    const first = bytes[i];
    if (first !== 0x3c && first !== 0x6a && first !== 0x4a) continue;
    for (const marker of markers) {
      if (i + marker.length > bytes.length) continue;
      let match = true;
      for (let j = 0; j < marker.length; j++) {
        let byte = bytes[i + j];
        if (byte >= 0x41 && byte <= 0x5a) byte += 0x20; // A-Z → a-z
        if (byte !== marker[j]) {
          match = false;
          break;
        }
      }
      if (match) return true;
    }
  }
  return false;
}
