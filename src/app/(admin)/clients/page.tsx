import type { Metadata } from "next";

import { ClientFormDialog } from "@/components/clients/client-form-dialog";
import { ClientsAnnouncer } from "@/components/clients/clients-announcer";
import { ClientsFilters } from "@/components/clients/clients-filters";
import { ClientsTable } from "@/components/clients/clients-table";
import { requireRole } from "@/lib/auth/session";
import { listClients } from "@/lib/clients/queries";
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
 * vuelve a comprobarlo antes de leer.
 */
export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const filters = parseClientFilters(await searchParams);
  const clients = await listClients(filters);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-semibold text-text-strong">Clientes</h1>
          <p className="text-sm text-muted-foreground">
            {clients.length === 1 ? "1 cliente" : `${clients.length} clientes`}
          </p>
        </div>
      </header>
      <ClientsAnnouncer>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <ClientsFilters filters={filters} />
          <ClientFormDialog />
        </div>
        <ClientsTable clients={clients} />
      </ClientsAnnouncer>
    </div>
  );
}
