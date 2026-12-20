import { cache } from "react";

import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import { LIST_PAGE_SIZE, type Paginated } from "@/lib/pagination";
import { createClient } from "@/lib/supabase/server";

/*
 * Avisos del técnico (F-NOT-1). La RLS solo deja ver los propios; el guard va
 * delante en cada consulta (RN-05).
 */

export type NotificationRow = {
  id: string;
  created_at: string;
  read_at: string | null;
  work_order_id: string;
  /* null si la orden ya no es visible para el técnico (reasignada a otro). */
  order: { code: string; title: string } | null;
};

/* N.º de avisos sin leer del técnico actual (una lectura por petición: layout y página). Ante un error, 0. */
export const getUnreadNotificationsCount = cache(async (): Promise<number> => {
  await requireRole("technician");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("unread_notifications_count");
  if (error) {
    logServerError("notifications.unread_count", error);
    return 0;
  }
  return data ?? 0;
});

const SELECT = "id, created_at, read_at, work_order_id, order:work_orders(code, title)";

/*
 * Página de avisos: primero los no leídos (del más reciente al más antiguo) y
 * después los leídos, empezando por los últimos que se leyeron. Una página
 * fuera de rango se acota a la última.
 */
export async function listMyNotifications(page: number): Promise<Paginated<NotificationRow>> {
  const user = await requireRole("technician");
  const supabase = await createClient();

  async function fetchPage(p: number) {
    const from = (p - 1) * LIST_PAGE_SIZE;
    return supabase
      .from("notifications")
      .select(SELECT, { count: "exact" })
      .eq("recipient_id", user.id)
      .order("read_at", { ascending: false, nullsFirst: true })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + LIST_PAGE_SIZE - 1);
  }

  let current = Math.max(1, page);
  let result = await fetchPage(current);
  const total = result.count ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / LIST_PAGE_SIZE));
  if (!result.error && current > pageCount) {
    current = pageCount;
    result = await fetchPage(current);
  }
  if (result.error) {
    logServerError("notifications.list_mine", result.error);
    throw new Error("No se pudieron cargar tus avisos.");
  }

  return {
    items: result.data.map((row) => ({
      id: row.id,
      created_at: row.created_at,
      read_at: row.read_at,
      work_order_id: row.work_order_id,
      // La RLS de work_orders puede ocultar la orden aunque el tipo diga que existe.
      order: (row.order as { code: string; title: string } | null) ?? null,
    })),
    page: current,
    pageCount,
    total,
  };
}
