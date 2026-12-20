import type { Metadata } from "next";

import { ClientFormDialog } from "@/components/clients/client-form-dialog";
import { ClientsAnnouncer } from "@/components/clients/clients-announcer";
import { ClientsFilters } from "@/components/clients/clients-filters";
import { ClientsList } from "@/components/clients/clients-list";
import { ListHeader } from "@/components/flow/list-header";
import { ListPagination } from "@/components/flow/list-pagination";
import { requireRole } from "@/lib/auth/session";
import { listClients } from "@/lib/clients/queries";
import { CLIENTS_PAGE_SIZE, listHref, paginate, parsePage } from "@/lib/pagination";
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
 * vuelve a comprobarlo antes de leer. Tarjetas paginadas (§6.4, ?page=).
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
  const list = paginate(clients, parsePage(params.page), CLIENTS_PAGE_SIZE);
  const query = { q: filters.q, status: filters.status === "active" ? "" : filters.status };

  return (
    <div className="flex flex-col gap-4">
      <ClientsAnnouncer
        before={
          <ListHeader
            title="Clientes"
            summary={clients.length === 1 ? "1 cliente" : `${clients.length} clientes`}
            action={<ClientFormDialog />}
          />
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
