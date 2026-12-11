import type { Metadata } from "next";

import { ActivityFilters } from "@/components/activity/activity-filters";
import { ActivityPagination } from "@/components/activity/activity-pagination";
import { ActivityList } from "@/components/activity/activity-list";
import { ActivityTabs } from "@/components/billing/activity-tabs";
import { parseActivityFilters } from "@/lib/activity/filters";
import { listActivity, listActivityActors } from "@/lib/activity/queries";
import { requireRole } from "@/lib/auth/session";

/* El título también va tras el guard, como en /work-orders (RN-05). */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("admin");
  return { title: "Actividad" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/*
 * Registro de actividad (F-ACT-1), solo admin. Guard en la página (además del
 * layout) para que ningún dato llegue en el RSC payload a otro rol; las
 * consultas vuelven a comprobarlo antes de leer. Lista compacta (#48), 10 por página.
 */
export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const filters = parseActivityFilters(await searchParams);
  const [activity, actors] = await Promise.all([listActivity(filters), listActivityActors()]);

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold text-text-strong">Actividad</h1>
        <p className="text-sm text-muted-foreground">
          {activity.total === 1 ? "1 registro" : `${activity.total} registros`} · hora de Madrid
        </p>
      </header>
      <ActivityTabs current="log" />
      <ActivityFilters filters={filters} actors={actors} />
      <ActivityList rows={activity.rows} />
      <ActivityPagination filters={filters} page={activity.page} pageCount={activity.pageCount} />
    </div>
  );
}
