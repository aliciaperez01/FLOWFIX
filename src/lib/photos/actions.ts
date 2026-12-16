"use server";

import { revalidatePath } from "next/cache";

import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import {
  RATE_LIMITS,
  checkRateLimit,
  logRateLimited,
  rateLimitKeys,
  retryMinutes,
} from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { workOrderIdSchema } from "@/lib/validation/work-orders";

import { MAX_PHOTO_BYTES, MAX_PHOTOS_PER_ORDER, PHOTO_BUCKET } from "./constants";
import { PHOTO_ERRORS, photoDbErrorMessage, rateLimitedMessage, rejectionMessage } from "./errors";
import { processPhoto } from "./process";

export type PhotoActionState = { status: "idle" | "error" | "success"; message: string | null };

function revalidateOrder(orderId: string) {
  revalidatePath(`/my-orders/${orderId}`);
  revalidatePath(`/work-orders/${orderId}`);
}

/*
 * Comprobación previa con la sesión del técnico (RLS): la orden es suya, está
 * en curso y tiene menos de 3 fotos. Evita subir el objeto si se va a rechazar;
 * la garantía final es el trigger al insertar la fila.
 */
async function checkOrder(orderId: string, technicianId: string | null): Promise<string | null> {
  const supabase = await createClient();
  const { data: order } = await supabase
    .from("work_orders")
    .select("status, technician_id")
    .eq("id", orderId)
    .maybeSingle();
  if (!order || !technicianId || order.technician_id !== technicianId) return PHOTO_ERRORS.notAssigned;
  if (order.status !== "in_progress") return PHOTO_ERRORS.locked;
  const { count } = await supabase
    .from("work_order_photos")
    .select("id", { count: "exact", head: true })
    .eq("work_order_id", orderId);
  if ((count ?? 0) >= MAX_PHOTOS_PER_ORDER) return PHOTO_ERRORS.limit;
  return null;
}

/*
 * Subida (F-OT-8, RN-11; ARCHITECTURE §4 «Fotos — defensa en profundidad»):
 * técnico asignado, orden en curso, < 3 fotos, ≤ 4 MB, firma de bytes,
 * recodificación a WebP sin metadatos, nombre generado en servidor, objeto con
 * service_role y fila con la sesión del técnico (RLS + trigger). Si la fila
 * falla, se borra el objeto.
 */
export async function uploadWorkOrderPhotoAction(
  _prev: PhotoActionState,
  formData: FormData,
): Promise<PhotoActionState> {
  const user = await requireRole("technician");
  const orderId = workOrderIdSchema.safeParse(formData.get("work_order_id"));
  const file = formData.get("photo");
  if (!orderId.success) return { status: "error", message: PHOTO_ERRORS.invalid };
  if (!(file instanceof File) || file.size === 0) return { status: "error", message: PHOTO_ERRORS.empty };
  // Antes de leer el contenido: no se carga en memoria nada mayor del límite.
  if (file.size > MAX_PHOTO_BYTES) return { status: "error", message: PHOTO_ERRORS.tooLarge };

  const supabase = await createClient();
  const { data: technicianId } = await supabase.rpc("current_technician_id");
  const blocked = await checkOrder(orderId.data, technicianId ?? null);
  if (blocked) return { status: "error", message: blocked };

  // RN-13: se consume antes de procesar (la recodificación es lo más costoso).
  const rateKey = rateLimitKeys.photo(user.id);
  const { limit, windowSeconds } = RATE_LIMITS.photoUpload;
  const rate = await checkRateLimit(rateKey, limit, windowSeconds, { consume: true });
  if (!rate.ok) return { status: "error", message: PHOTO_ERRORS.upload };
  if (rate.limited) {
    logRateLimited("work_order_photos.rate_limited", rateKey);
    return { status: "error", message: rateLimitedMessage(retryMinutes(rate.retryAfter)) };
  }

  const processed = await processPhoto(new Uint8Array(await file.arrayBuffer()));
  if (!processed.ok) return { status: "error", message: rejectionMessage(processed.reason) };
  const { photo } = processed;

  const photoId = crypto.randomUUID();
  const path = `${orderId.data}/${photoId}.webp`;
  const admin = createAdminClient();
  const { error: uploadError } = await admin.storage
    .from(PHOTO_BUCKET)
    .upload(path, photo.data, { contentType: "image/webp", upsert: false, cacheControl: "300" });
  if (uploadError) {
    logServerError("work_order_photos.upload", uploadError, { orderId: orderId.data });
    return { status: "error", message: PHOTO_ERRORS.upload };
  }

  const { error: insertError } = await supabase.from("work_order_photos").insert({
    id: photoId,
    work_order_id: orderId.data,
    technician_id: technicianId as string,
    storage_path: path,
    width: photo.width,
    height: photo.height,
    size_bytes: photo.size,
  });
  if (insertError) {
    const { error: cleanupError } = await admin.storage.from(PHOTO_BUCKET).remove([path]);
    if (cleanupError) logServerError("work_order_photos.cleanup", cleanupError, { orderId: orderId.data });
    logServerError("work_order_photos.insert", insertError, { orderId: orderId.data });
    return { status: "error", message: photoDbErrorMessage(insertError, PHOTO_ERRORS.upload) };
  }

  revalidateOrder(orderId.data);
  return { status: "success", message: "Foto añadida." };
}

/*
 * Quitar una foto propia con la orden en curso: primero la fila (RLS + trigger
 * deciden), después el objeto. Si falla el objeto queda huérfano en el bucket
 * privado (sin fila no se firma ni se muestra) y se registra.
 */
export async function deleteWorkOrderPhotoAction(
  _prev: PhotoActionState,
  formData: FormData,
): Promise<PhotoActionState> {
  await requireRole("technician");
  const photoId = workOrderIdSchema.safeParse(formData.get("photo_id"));
  if (!photoId.success) return { status: "error", message: PHOTO_ERRORS.invalid };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_order_photos")
    .delete()
    .eq("id", photoId.data)
    .select("work_order_id, storage_path")
    .maybeSingle();
  if (error) {
    logServerError("work_order_photos.delete", error, { photoId: photoId.data });
    return { status: "error", message: photoDbErrorMessage(error, PHOTO_ERRORS.remove) };
  }
  if (!data) return { status: "error", message: PHOTO_ERRORS.notAssigned };

  const { error: removeError } = await createAdminClient().storage.from(PHOTO_BUCKET).remove([data.storage_path]);
  if (removeError) logServerError("work_order_photos.remove_object", removeError, { photoId: photoId.data });

  revalidateOrder(data.work_order_id);
  return { status: "success", message: "Foto quitada." };
}
