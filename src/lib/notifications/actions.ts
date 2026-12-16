"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "@/lib/validation/zod";

import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";

/*
 * Acciones de los avisos (F-NOT-1), solo técnico (RN-05). El UPDATE de read_at
 * solo es posible con la RPC `mark_notifications_read`, que marca únicamente
 * los avisos propios (los ids ajenos se ignoran).
 */

export type NotificationActionState = { status: "idle" | "error" | "success"; message: string | null };

/* z.guid y no z.uuid: los ids del seed no siguen la variante RFC 4122. */
const notificationIdSchema = z.guid();

/* Abrir un aviso: lo marca leído y lleva a su orden. Sin JavaScript funciona igual (form). */
export async function openNotificationAction(formData: FormData): Promise<void> {
  await requireRole("technician");
  const parsed = notificationIdSchema.safeParse(formData.get("id"));
  if (!parsed.success) {
    refresh();
    return;
  }

  const supabase = await createClient();
  const { data: notification, error } = await supabase
    .from("notifications")
    .select("id, work_order_id")
    .eq("id", parsed.data)
    .maybeSingle();
  if (error) logServerError("notifications.open", error);
  if (!notification) {
    refresh();
    return;
  }

  const { error: markError } = await supabase.rpc("mark_notifications_read", { p_ids: [notification.id] });
  if (markError) logServerError("notifications.mark_one", markError);

  redirect(`/my-orders/${notification.work_order_id}`);
}

/* Marcar como leído un aviso sin abrirlo (orden ya no visible) o todos (sin id). */
export async function markNotificationsReadAction(
  _prev: NotificationActionState,
  formData: FormData,
): Promise<NotificationActionState> {
  await requireRole("technician");
  const raw = formData.get("id");
  let ids: string[] | undefined;
  if (raw !== null && raw !== "") {
    const parsed = notificationIdSchema.safeParse(raw);
    if (!parsed.success) return { status: "error", message: "Aviso no válido." };
    ids = [parsed.data];
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("mark_notifications_read", ids ? { p_ids: ids } : {});
  if (error) {
    logServerError("notifications.mark", error);
    return { status: "error", message: "No se pudieron marcar los avisos. Inténtalo de nuevo." };
  }

  refresh();
  if (!ids) {
    return {
      status: "success",
      message: data === 0 ? "No tenías avisos sin leer." : "Todos los avisos están marcados como leídos.",
    };
  }
  return { status: "success", message: "Aviso marcado como leído." };
}
