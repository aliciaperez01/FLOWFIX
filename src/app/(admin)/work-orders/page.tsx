import type { Metadata } from "next";

import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { ListPagination } from "@/components/flow/list-pagination";
import { WorkOrderFormDialog } from "@/components/work-orders/work-order-form-dialog";
import { WorkOrdersFilters } from "@/components/work-orders/work-orders-filters";
import { WorkOrdersList } from "@/components/work-orders/work-orders-list";
import { requireRole } from "@/lib/auth/session";
import { listHref, paginate, parsePage } from "@/lib/pagination";
import { listWorkOrderOptions, listWorkOrders } from "@/lib/work-orders/queries";
import { parseWorkOrderFilters, type WorkOrderFilters } from "@/lib/validation/work-orders";

/* El título también va tras el guard, como en /clients (RN-05). */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("admin");
  return { title: "Órdenes de trabajo" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/* Filtros distintos del valor por defecto, para los enlaces de paginación. */
function filterQuery(filters: WorkOrderFilters): Record<string, string> {
  const keep = (value: string) => (value === "all" ? "" : value);
  return {
    q: filters.q,
    status: keep(filters.status),
    priority: keep(filters.priority),
    client: keep(filters.client),
    technician: keep(filters.technician),
    from: filters.from,
    to: filters.to,
  };
}

/*
 * Órdenes de trabajo del admin (F-OT-1..3). Guard en la página (además del
 * layout) para que ningún dato llegue en el RSC payload a otro rol; las
 * consultas vuelven a comprobarlo antes de leer. Lista compacta paginada (#48, ?page=).
 */
export default async function WorkOrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const params = await searchParams;
  const filters = parseWorkOrderFilters(params);
  const [orders, options] = await Promise.all([listWorkOrders(filters), listWorkOrderOptions()]);
  const list = paginate(orders, parsePage(params.page));
  const query = filterQuery(filters);

  return (
    <div className="flex flex-col gap-4">
      <ActionAnnouncer
        before={
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <h1 className="text-2xl font-semibold text-text-strong">Órdenes de trabajo</h1>
              <p className="text-sm text-muted-foreground">
                {orders.length === 1 ? "1 orden" : `${orders.length} órdenes`}
              </p>
            </div>
            <WorkOrderFormDialog clients={options.clients} technicians={options.technicians} />
          </header>
        }
      >
        <WorkOrdersFilters filters={filters} options={options} />
        <WorkOrdersList orders={list.items} technicians={options.technicians} />
        <ListPagination
          label="Paginación de órdenes"
          page={list.page}
          pageCount={list.pageCount}
          prevHref={listHref("/work-orders", query, list.page - 1)}
          nextHref={listHref("/work-orders", query, list.page + 1)}
        />
      </ActionAnnouncer>
    </div>
  );
}
