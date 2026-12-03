import type { Metadata } from "next";

import { CompletedWeekCard } from "@/components/dashboard/completed-week-card";
import { PendingQueueCard } from "@/components/dashboard/pending-queue-card";
import { TodayLoadCard } from "@/components/dashboard/today-load-card";
import { WeekBoard } from "@/components/dashboard/week-board";
import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { BentoGrid } from "@/components/flow/bento";
import { requireRole } from "@/lib/auth/session";
import { getDashboardData } from "@/lib/dashboard/queries";
import { parseWeekParam, zonedTodayKey } from "@/lib/work-orders/dates";

/* El título también va tras el guard: si fuera estático, saldría en el <head> para otros roles. */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("admin");
  return { title: "Panel" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/*
 * Panel del admin en bento (§6.4). El guard va en la página y no solo en el
 * layout: Next renderiza la página en paralelo al layout, así que sin él su
 * contenido llegaría en el RSC payload antes de la redirección (RN-05).
 * `?week=YYYY-MM-DD` elige la semana mostrada (se normaliza a su lunes).
 */
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const params = await searchParams;
  /* «Hoy» en Europe/Madrid, tras leer la petición (datos dinámicos). */
  const today = zonedTodayKey();
  const monday = parseWeekParam(params.week, today);
  const data = await getDashboardData(monday, today);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold text-text-strong">Panel</h1>
        <p className="text-sm text-muted-foreground">Resumen de la operación.</p>
      </header>
      <ActionAnnouncer>
        <BentoGrid>
          <WeekBoard week={data.week} />
          <PendingQueueCard pending={data.pending} technicians={data.technicians} />
          <TodayLoadCard loads={data.today} />
          <CompletedWeekCard completed={data.completed} />
        </BentoGrid>
      </ActionAnnouncer>
    </div>
  );
}
