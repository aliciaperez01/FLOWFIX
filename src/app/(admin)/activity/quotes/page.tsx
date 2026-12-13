import type { Metadata } from "next";

import { ActivityTabs } from "@/components/billing/activity-tabs";
import { QuotesFilters } from "@/components/billing/billing-filters";
import { QuoteEditorDialog } from "@/components/billing/quote-editor-dialog";
import { QuotesList } from "@/components/billing/quotes-list";
import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { ListHeader } from "@/components/flow/list-header";
import { ListPagination } from "@/components/flow/list-pagination";
import { requireRole } from "@/lib/auth/session";
import { listBillingClients, listQuotes, listServices } from "@/lib/billing/queries";
import { billingIdSchema, parseQuoteFilters } from "@/lib/billing/validation";
import { LIST_PAGE_SIZE, listHref, paginate, parsePage } from "@/lib/pagination";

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
 * `?quote=<id>` (enlace PRE-… del detalle de orden, #43) abre ese presupuesto
 * en su modal; sin ?page= explícito se muestra la página en la que cae.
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
  const quoteParam = billingIdSchema.safeParse(Array.isArray(params.quote) ? params.quote[0] : params.quote);
  const openIndex = quoteParam.success ? quotes.findIndex((quote) => quote.id === quoteParam.data) : -1;
  const page =
    openIndex >= 0 && params.page === undefined ? Math.floor(openIndex / LIST_PAGE_SIZE) + 1 : parsePage(params.page);
  const list = paginate(quotes, page);
  const query = {
    status: filters.status === "all" ? "" : filters.status,
    client: filters.client === "all" ? "" : filters.client,
  };

  return (
    <div className="flex flex-col gap-4">
      <ActionAnnouncer
        before={
          <>
            <ListHeader
              title="Actividad"
              summary={`${quotes.length === 1 ? "1 presupuesto" : `${quotes.length} presupuestos`} · totales con IVA`}
              action={<QuoteEditorDialog clients={clients} services={services} />}
            />
            <ActivityTabs current="quotes" />
          </>
        }
      >
        <QuotesFilters filters={filters} clients={clients} />
        <QuotesList
          quotes={list.items}
          clients={clients}
          services={services}
          initialQuoteId={openIndex >= 0 ? quotes[openIndex].id : null}
        />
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
