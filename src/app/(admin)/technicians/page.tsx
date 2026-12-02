import type { Metadata } from "next";

import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { TechniciansFilters } from "@/components/technicians/technicians-filters";
import { TechniciansTable } from "@/components/technicians/technicians-table";
import { requireRole } from "@/lib/auth/session";
import { listTechnicians } from "@/lib/technicians/queries";
import { parseTechnicianFilters } from "@/lib/validation/technicians";

/* El título también va tras el guard, como en /clients (RN-05). */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("admin");
  return { title: "Técnicos" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/*
 * Gestión de técnicos (F-TEC-1 sin alta, F-TEC-2). Guard en la página (además
 * del layout) para que ningún dato llegue en el RSC payload a otro rol;
 * `listTechnicians` vuelve a comprobarlo antes de leer.
 */
export default async function TechniciansPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const filters = parseTechnicianFilters(await searchParams);
  const technicians = await listTechnicians(filters);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold text-text-strong">Técnicos</h1>
        <p className="text-sm text-muted-foreground">
          {technicians.length === 1 ? "1 técnico" : `${technicians.length} técnicos`}
        </p>
      </header>
      <ActionAnnouncer>
        <TechniciansFilters filters={filters} />
        <TechniciansTable technicians={technicians} />
      </ActionAnnouncer>
    </div>
  );
}
