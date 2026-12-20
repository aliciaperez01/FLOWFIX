import type { Metadata } from "next";

import { MyOrdersBento } from "@/components/work-orders/my-orders-bento";
import { MyOrdersGroupedList, MyOrdersList } from "@/components/work-orders/my-orders-list";
import { MyOrdersViewFilter } from "@/components/work-orders/my-orders-view-filter";
import { ListHeader } from "@/components/flow/list-header";
import { requireRole } from "@/lib/auth/session";
import { parseMyOrdersView, type MyOrdersView } from "@/lib/validation/work-orders";
import { zonedTodayKey } from "@/lib/work-orders/dates";
import { groupMyOrders } from "@/lib/work-orders/my-orders-groups";
import { listMyWorkOrders } from "@/lib/work-orders/queries";

/* El título también va tras el guard: si fuera estático, saldría en el <head> para otros roles. */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("technician");
  return { title: "Tareas pendientes" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

const EMPTY_MESSAGE: Record<MyOrdersView, string> = {
  active: "No tienes órdenes asignadas ni en curso.",
  completed: "Aún no has completado ninguna orden.",
  all: "No tienes órdenes.",
};

/*
 * Órdenes del técnico (F-OT-4): activas por defecto; orden de la lista en §6.3.
 * Guard en la página además del layout (el layout no impide que la página se
 * renderice); la consulta lo vuelve a comprobar y la RLS es la última barrera.
 */
export default async function MyOrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("technician");
  const view = parseMyOrdersView(await searchParams);
  const orders = await listMyWorkOrders(view);

  const groups = view === "active" && orders.length > 0 ? groupMyOrders(orders, zonedTodayKey()) : null;

  return (
    <div className="flex flex-col gap-6">
      <ListHeader title="Tareas pendientes" summary={orders.length === 1 ? "1 orden" : `${orders.length} órdenes`} />
      <MyOrdersViewFilter view={view} />
      {groups ? (
        <>
          <div className="lg:hidden">
            <MyOrdersGroupedList groups={groups} />
          </div>
          <div className="hidden lg:block">
            <MyOrdersBento groups={groups} />
          </div>
        </>
      ) : (
        <MyOrdersList orders={orders} emptyMessage={EMPTY_MESSAGE[view]} />
      )}
    </div>
  );
}
