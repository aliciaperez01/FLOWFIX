// @vitest-environment node
// Issue #69 · Fotos de la intervención (SPEC F-OT-8, RN-11; ARCHITECTURE §4 capas 2 y 3).
// Validación por firma de bytes y recodificación con sharp, sin BD. Las imágenes se generan aquí.
// Reglas de orden/rol/límite y acceso al bucket: tests/integration/work-order-photos.test.ts.
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { processPhoto } from "@/lib/photos/process";

const enc = (text: string) => new TextEncoder().encode(text);
const jpeg = (width = 64, height = 48) =>
  sharp({ create: { width, height, channels: 3, background: "#4f646f" } }).jpeg().toBuffer();

describe("Issue #69 · criterio 1: rechazos por contenido (RN-11)", () => {
  it("texto renombrado a .jpg, SVG, HTML y JPEG falso (solo cabecera) → no es una foto", async () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...enc("no soy una imagen de verdad")]);
    for (const input of [
      enc("hola, soy un .txt llamado foto.jpg"),
      enc('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      enc("<!DOCTYPE html><html><body>x</body></html>"),
      fakeJpeg,
    ]) {
      expect(await processPhoto(input)).toEqual({ ok: false, reason: "not_image" });
    }
  });

  it("polyglot: JPEG válido con HTML/script incrustado → rechazado", async () => {
    const valid = await jpeg();
    expect((await processPhoto(new Uint8Array(valid))).ok).toBe(true); // control: la misma imagen sola pasa
    const polyglot = Buffer.concat([valid, Buffer.from("<html><script>alert(document.cookie)</script></html>")]);
    expect(await processPhoto(new Uint8Array(polyglot))).toEqual({ ok: false, reason: "not_image" });
  });

  it("más de 8 MB → too_large (sin decodificar) y más de 40 MP → too_many_pixels", async () => {
    const big = new Uint8Array(8 * 1024 * 1024 + 1);
    big.set([0xff, 0xd8, 0xff]);
    expect(await processPhoto(big)).toEqual({ ok: false, reason: "too_large" });
    // 8000 × 6000 = 48 MP; el PNG de un color pesa poco, así que solo frena el límite de píxeles.
    const huge = await sharp({ create: { width: 8000, height: 6000, channels: 3, background: "#fff" } }).png().toBuffer();
    expect(huge.byteLength).toBeLessThan(8 * 1024 * 1024);
    expect(await processPhoto(new Uint8Array(huge))).toEqual({ ok: false, reason: "too_many_pixels" });
  });
});

describe("Issue #69 · criterio 2: la foto guardada no conserva EXIF/GPS", () => {
  it("JPEG con GPS → WebP nuevo sin EXIF, XMP ni ICC, lado mayor ≤ 2048", async () => {
    const withGps = await sharp({ create: { width: 3000, height: 1000, channels: 3, background: "#b7adcf" } })
      .withExif({
        IFD0: { Make: "FlowFixTestCam", Model: "Secreto" },
        IFD3: { GPSLatitudeRef: "N", GPSLatitude: "37/1 23/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "5/1 59/1 0/1" },
      })
      .jpeg()
      .toBuffer();
    const inMeta = await sharp(withGps).metadata();
    expect(inMeta.exif, "control: la entrada lleva EXIF").toBeDefined();
    expect(withGps.includes("FlowFixTestCam")).toBe(true);

    const result = await processPhoto(new Uint8Array(withGps));
    if (!result.ok) throw new Error(`rechazada: ${result.reason}`);
    const out = result.photo.data;
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(meta.icc).toBeUndefined();
    expect(out.includes("FlowFixTestCam")).toBe(false);
    expect(out.includes("Exif")).toBe(false);
    expect(Math.max(result.photo.width, result.photo.height)).toBe(2048);
    expect(result.photo.size).toBe(out.byteLength);
    expect(result.photo.size).toBeLessThanOrEqual(2 * 1024 * 1024); // límite del bucket
  });
});
