import type { Metadata } from "next";

import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { WorkOrderFormDialog } from "@/components/work-orders/work-order-form-dialog";
import { WorkOrdersFilters } from "@/components/work-orders/work-orders-filters";
import { WorkOrdersTable } from "@/components/work-orders/work-orders-table";
import { requireRole } from "@/lib/auth/session";
import { listWorkOrderOptions, listWorkOrders } from "@/lib/work-orders/queries";
import { parseWorkOrderFilters } from "@/lib/validation/work-orders";

/* El título también va tras el guard, como en /clients (RN-05). */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("admin");
  return { title: "Órdenes de trabajo" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/*
 * Órdenes de trabajo del admin (F-OT-1..3). Guard en la página (además del
 * layout) para que ningún dato llegue en el RSC payload a otro rol; las
 * consultas vuelven a comprobarlo antes de leer.
 */
export default async function WorkOrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const filters = parseWorkOrderFilters(await searchParams);
  const [orders, options] = await Promise.all([listWorkOrders(filters), listWorkOrderOptions()]);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-semibold text-text-strong">Órdenes de trabajo</h1>
          <p className="text-sm text-muted-foreground">
            {orders.length === 1 ? "1 orden" : `${orders.length} órdenes`}
          </p>
        </div>
      </header>
      <ActionAnnouncer>
        <div className="flex justify-end">
          <WorkOrderFormDialog clients={options.clients} technicians={options.technicians} />
        </div>
        <WorkOrdersFilters filters={filters} options={options} />
        <WorkOrdersTable orders={orders} technicians={options.technicians} />
      </ActionAnnouncer>
    </div>
  );
}
