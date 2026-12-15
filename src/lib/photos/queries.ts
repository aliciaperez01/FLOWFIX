import "server-only";

import { logServerError } from "@/lib/errors/log";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

import { PHOTO_BUCKET, PHOTO_URL_TTL_SECONDS } from "./constants";

export type WorkOrderPhoto = {
  id: string;
  url: string | null;
  width: number;
  height: number;
  created_at: string;
};

/*
 * Fotos de una orden con URL firmada de 5 min (RN-11, ARCHITECTURE §4 capa 5).
 * Las filas se leen con la sesión (RLS: admin, o el técnico de la orden); solo
 * se firman las rutas que la RLS ha devuelto. Quien llama ya ha pasado
 * requireRole y comprobado que la orden es visible.
 */
export async function listWorkOrderPhotos(orderId: string): Promise<WorkOrderPhoto[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_order_photos")
    .select("id, storage_path, width, height, created_at")
    .eq("work_order_id", orderId)
    .order("created_at");
  if (error) {
    logServerError("work_order_photos.list", error, { orderId });
    return [];
  }
  if (!data.length) return [];

  const { data: signed, error: signError } = await createAdminClient()
    .storage.from(PHOTO_BUCKET)
    .createSignedUrls(
      data.map((photo) => photo.storage_path),
      PHOTO_URL_TTL_SECONDS,
    );
  if (signError) logServerError("work_order_photos.sign", signError, { orderId });
  const urlByPath = new Map((signed ?? []).map((item) => [item.path, item.signedUrl]));

  return data.map((photo) => ({
    id: photo.id,
    url: urlByPath.get(photo.storage_path) ?? null,
    width: photo.width,
    height: photo.height,
    created_at: photo.created_at,
  }));
}
