import type { Metadata } from "next";

import { ActivityTabs } from "@/components/billing/activity-tabs";
import { QuotesFilters } from "@/components/billing/billing-filters";
import { QuoteEditorDialog } from "@/components/billing/quote-editor-dialog";
import { QuotesList } from "@/components/billing/quotes-list";
import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { ListPagination } from "@/components/flow/list-pagination";
import { requireRole } from "@/lib/auth/session";
import { listBillingClients, listQuotes, listServices } from "@/lib/billing/queries";
import { parseQuoteFilters } from "@/lib/billing/validation";
import { listHref, paginate, parsePage } from "@/lib/pagination";

/* El título también va tras el guard (RN-05, RN-07). */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("admin");
  return { title: "Presupuestos · Actividad" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/*
 * Presupuestos (F-PRE-1..3), solo admin (RN-07). Guard en la página (además
 * del layout) y en cada consulta; la RLS es la segunda barrera.
 * Lista compacta paginada (#48, ?page=), filtrable por estado y cliente.
 */
export default async function QuotesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const params = await searchParams;
  const filters = parseQuoteFilters(params);
  const [quotes, clients, services] = await Promise.all([
    listQuotes(filters),
    listBillingClients(),
    listServices("all"),
  ]);
  const list = paginate(quotes, parsePage(params.page));
  const query = {
    status: filters.status === "all" ? "" : filters.status,
    client: filters.client === "all" ? "" : filters.client,
  };

  return (
    <div className="flex flex-col gap-4">
      <ActionAnnouncer
        before={
          <>
            <header className="flex flex-col gap-1.5">
              <h1 className="text-2xl font-semibold text-text-strong">Actividad</h1>
              <p className="text-sm text-muted-foreground">Presupuestos · totales con IVA</p>
            </header>
            <ActivityTabs current="quotes" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                {quotes.length === 1 ? "1 presupuesto" : `${quotes.length} presupuestos`}
              </p>
              <QuoteEditorDialog clients={clients} services={services} />
            </div>
          </>
        }
      >
        <QuotesFilters filters={filters} clients={clients} />
        <QuotesList quotes={list.items} clients={clients} services={services} />
        <ListPagination
          label="Paginación de presupuestos"
          page={list.page}
          pageCount={list.pageCount}
          prevHref={listHref("/activity/quotes", query, list.page - 1)}
          nextHref={listHref("/activity/quotes", query, list.page + 1)}
        />
      </ActionAnnouncer>
    </div>
  );
}
