/*
 * Límites de las fotos de la intervención (SPEC F-OT-8, RN-11; ARCHITECTURE §4).
 * Sin `server-only`: el cliente los usa para la UX (contador, reducción), pero
 * el servidor los vuelve a aplicar siempre.
 */
export const MAX_PHOTOS_PER_ORDER = 3;
/* Tamaño máximo del archivo recibido (antes de recodificar). */
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
/* Píxeles máximos de la imagen de entrada (ancho × alto). */
export const MAX_PHOTO_PIXELS = 40_000_000;
/* Lado mayor de la imagen guardada (y de la reducción en el cliente). */
export const MAX_PHOTO_SIDE = 2048;
/* Duración de las URL firmadas, en segundos. */
export const PHOTO_URL_TTL_SECONDS = 5 * 60;
export const PHOTO_BUCKET = "work-order-photos";
