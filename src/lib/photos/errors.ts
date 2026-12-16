import { classifyDbError } from "@/lib/errors/db";

import { MAX_PHOTOS_PER_ORDER } from "./constants";
import type { PhotoRejection } from "./process";

/* Mensajes de las fotos (RN-11). Nunca se muestra el texto técnico de la BD ni de sharp. */
export const PHOTO_ERRORS = {
  invalid: "Solicitud no válida.",
  empty: "Elige una foto.",
  tooLarge: "La foto pesa más de 4 MB.",
  notImage: "El archivo no es una foto válida (JPEG, PNG o WebP).",
  tooManyPixels: "La foto tiene demasiada resolución (máximo 40 megapíxeles).",
  limit: `La orden ya tiene ${MAX_PHOTOS_PER_ORDER} fotos. Quita una para añadir otra.`,
  locked: "Las fotos solo se pueden cambiar con la orden en curso.",
  notAssigned: "Esta orden no está asignada a ti.",
  upload: "No se pudo guardar la foto. Inténtalo de nuevo.",
  remove: "No se pudo quitar la foto. Inténtalo de nuevo.",
} as const;

/* RN-13: 10 subidas en 10 min por técnico. */
export function rateLimitedMessage(minutes: number): string {
  return `Has subido demasiadas fotos seguidas. Espera ${minutes} min e inténtalo de nuevo.`;
}

export function rejectionMessage(reason: PhotoRejection): string {
  switch (reason) {
    case "empty":
      return PHOTO_ERRORS.empty;
    case "too_large":
      return PHOTO_ERRORS.tooLarge;
    case "too_many_pixels":
      return PHOTO_ERRORS.tooManyPixels;
    default:
      return PHOTO_ERRORS.notImage;
  }
}

/* Errores del trigger de work_order_photos (PHOTO_FORBIDDEN, PHOTO_LOCKED, PHOTO_LIMIT). */
export function photoDbErrorMessage(error: { code?: string; message?: string } | null, fallback: string): string {
  const message = error?.message ?? "";
  if (message.includes("PHOTO_LIMIT")) return PHOTO_ERRORS.limit;
  if (message.includes("PHOTO_LOCKED")) return PHOTO_ERRORS.locked;
  if (message.includes("PHOTO_FORBIDDEN") || classifyDbError(error) === "forbidden") return PHOTO_ERRORS.notAssigned;
  return fallback;
}
