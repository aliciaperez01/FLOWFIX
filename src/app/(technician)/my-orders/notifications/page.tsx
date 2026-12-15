import type { Metadata } from "next";

import { ListHeader } from "@/components/flow/list-header";
import { ListPagination } from "@/components/flow/list-pagination";
import { NotificationsList } from "@/components/notifications/notifications-list";
import { requireRole } from "@/lib/auth/session";
import { getUnreadNotificationsCount, listMyNotifications } from "@/lib/notifications/queries";
import { listHref, parsePage } from "@/lib/pagination";

/* El título también va tras el guard: si fuera estático, saldría en el <head> para otros roles. */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("technician");
  return { title: "Avisos" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/*
 * Avisos del técnico (F-NOT-1): asignaciones y reasignaciones de órdenes, del
 * más reciente al más antiguo, paginados de 10 en 10 (?page=, #48).
 * Guard en la página además del layout; las consultas lo repiten y la RLS
 * solo deja ver los avisos propios.
 */
export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("technician");
  const page = parsePage((await searchParams).page);
  const [list, unread] = await Promise.all([listMyNotifications(page), getUnreadNotificationsCount()]);
  const summary = `${list.total === 1 ? "1 aviso" : `${list.total} avisos`} · ${unread === 1 ? "1 sin leer" : `${unread} sin leer`}`;

  return (
    <div className="flex flex-col gap-4">
      <ListHeader title="Avisos" summary={summary} />
      <NotificationsList notifications={list.items} unread={unread} />
      <ListPagination
        label="Paginación de avisos"
        page={list.page}
        pageCount={list.pageCount}
        prevHref={listHref("/my-orders/notifications", {}, list.page - 1)}
        nextHref={listHref("/my-orders/notifications", {}, list.page + 1)}
      />
    </div>
  );
}
