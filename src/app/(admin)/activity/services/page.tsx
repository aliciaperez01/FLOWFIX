import type { Metadata } from "next";

import { ActivityTabs } from "@/components/billing/activity-tabs";
import { ServicesFilters } from "@/components/billing/billing-filters";
import { ServiceFormDialog } from "@/components/billing/service-form-dialog";
import { ServicesList } from "@/components/billing/services-list";
import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { ListPagination } from "@/components/flow/list-pagination";
import { requireRole } from "@/lib/auth/session";
import { listServices } from "@/lib/billing/queries";
import { parseServiceFilters } from "@/lib/billing/validation";
import { listHref, paginate, parsePage } from "@/lib/pagination";

/* El título también va tras el guard (RN-05, RN-07). */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("admin");
  return { title: "Servicios · Actividad" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/*
 * Catálogo de servicios (F-SRV-1), solo admin (RN-07). Guard en la página
 * (además del layout) y en la consulta; la RLS es la segunda barrera.
 * Lista compacta paginada (#48, ?page=).
 */
export default async function ServicesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const params = await searchParams;
  const { status } = parseServiceFilters(params);
  const services = await listServices(status);
  const list = paginate(services, parsePage(params.page));
  const query = { status: status === "active" ? "" : status };

  return (
    <div className="flex flex-col gap-4">
      <ActionAnnouncer
        before={
          <>
            <header className="flex flex-col gap-1.5">
              <h1 className="text-2xl font-semibold text-text-strong">Actividad</h1>
              <p className="text-sm text-muted-foreground">Catálogo de servicios · importes sin IVA</p>
            </header>
            <ActivityTabs current="services" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                {services.length === 1 ? "1 servicio" : `${services.length} servicios`}
              </p>
              <ServiceFormDialog />
            </div>
          </>
        }
      >
        <ServicesFilters status={status} />
        <ServicesList services={list.items} />
        <ListPagination
          label="Paginación de servicios"
          page={list.page}
          pageCount={list.pageCount}
          prevHref={listHref("/activity/services", query, list.page - 1)}
          nextHref={listHref("/activity/services", query, list.page + 1)}
        />
      </ActionAnnouncer>
    </div>
  );
}
