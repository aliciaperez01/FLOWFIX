import type { Metadata } from "next";

import { ClientFormDialog } from "@/components/clients/client-form-dialog";
import { ClientsAnnouncer } from "@/components/clients/clients-announcer";
import { ClientsFilters } from "@/components/clients/clients-filters";
import { ClientsList } from "@/components/clients/clients-list";
import { ListPagination } from "@/components/flow/list-pagination";
import { requireRole } from "@/lib/auth/session";
import { listClients } from "@/lib/clients/queries";
import { listHref, paginate, parsePage } from "@/lib/pagination";
import { parseClientFilters } from "@/lib/validation/clients";

/* El título también va tras el guard, como en /dashboard (RN-05). */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("admin");
  return { title: "Clientes" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/*
 * Gestión de clientes (F-CLI-1, F-CLI-2). Guard en la página (además del layout)
 * para que ningún dato llegue en el RSC payload a otro rol; `listClients`
 * vuelve a comprobarlo antes de leer. Lista compacta paginada (#48, ?page=).
 */
export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const params = await searchParams;
  const filters = parseClientFilters(params);
  const clients = await listClients(filters);
  const list = paginate(clients, parsePage(params.page));
  const query = { q: filters.q, status: filters.status === "active" ? "" : filters.status };

  return (
    <div className="flex flex-col gap-4">
      <ClientsAnnouncer
        before={
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <h1 className="text-2xl font-semibold text-text-strong">Clientes</h1>
              <p className="text-sm text-muted-foreground">
                {clients.length === 1 ? "1 cliente" : `${clients.length} clientes`}
              </p>
            </div>
            <ClientFormDialog />
          </header>
        }
      >
        <ClientsFilters filters={filters} />
        <ClientsList clients={list.items} />
        <ListPagination
          label="Paginación de clientes"
          page={list.page}
          pageCount={list.pageCount}
          prevHref={listHref("/clients", query, list.page - 1)}
          nextHref={listHref("/clients", query, list.page + 1)}
        />
      </ClientsAnnouncer>
    </div>
  );
}
