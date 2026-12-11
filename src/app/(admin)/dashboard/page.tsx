import type { Metadata } from "next";

import { EarningsChartCard } from "@/components/dashboard/earnings-chart-card";
import { InProgressCard } from "@/components/dashboard/in-progress-card";
import { OrdersByTypeCard } from "@/components/dashboard/orders-by-type-card";
import { PendingQueueCard } from "@/components/dashboard/pending-queue-card";
import { ScheduledWeekCard } from "@/components/dashboard/scheduled-week-card";
import { TechniciansTodayCard } from "@/components/dashboard/technicians-today-card";
import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { SegmentedLinks } from "@/components/flow/filters";
import { requireRole } from "@/lib/auth/session";
import {
  getDashboardSummary,
  getEarningsChart,
  getOrdersByType,
  getTechniciansToday,
  getWeekBoard,
  parseChartParam,
} from "@/lib/dashboard/queries";
import { startOfWeekKey, zonedTodayKey } from "@/lib/work-orders/dates";

/* El título también va tras el guard: si fuera estático, saldría en el <head> para otros roles. */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("admin");
  return { title: "Panel" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/*
 * Panel del admin (§6.4, #41, #51). El guard va en la página y no solo en el
 * layout: Next renderiza la página en paralelo al layout, así que sin él su
 * contenido llegaría en el RSC payload antes de la redirección (RN-05).
 * Bento sin calendario (vive en /planning): Pendientes + En curso | Programadas ·
 * semana + Ganancias vs completadas (#49) + Órdenes por tipo (#53); debajo, Técnicos hoy a todo el ancho. Con el contenido
 * por debajo de 54rem (móvil, tablet con menú), una columna en el mismo orden.
 * Único parámetro: `?chart=day|week|month` de los dos gráficos.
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
  const chart = parseChartParam(params.chart);

  const chartTools = (
    <SegmentedLinks
      label="Periodo del gráfico"
      items={(["day", "week", "month"] as const).map((range) => ({
        key: range,
        href: range === "day" ? "/dashboard" : `/dashboard?chart=${range}`,
        label: { day: "Día", week: "Semana", month: "Mes" }[range],
        current: range === chart,
      }))}
    />
  );

  const [summary, scheduledWeek, technicians, chartData, byType] = await Promise.all([
    getDashboardSummary(),
    getWeekBoard(startOfWeekKey(today), today),
    getTechniciansToday(today),
    getEarningsChart(chart, today),
    getOrdersByType(chart, today),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold text-text-strong">Panel</h1>
        <p className="text-sm text-muted-foreground">Resumen de la operación.</p>
      </header>
      <ActionAnnouncer>
        {/* Puntos de corte por el ancho del contenido (@container), no del viewport: con el menú desplegado en tablet el contenido es más estrecho. */}
        <div className="@container flex flex-col gap-5">
          {/* La última tarjeta de cada columna crece hasta igualar la otra: sin huecos. */}
          <div className="grid gap-5 @min-[54rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="flex min-w-0 flex-col gap-5 @min-[54rem]:[&>*:last-child]:flex-1">
              <PendingQueueCard pending={summary.pending} technicians={summary.technicians} />
              <InProgressCard inProgress={summary.inProgress} />
            </div>
            <div className="flex min-w-0 flex-col gap-5 @min-[54rem]:[&>*:last-child]:flex-1">
              <ScheduledWeekCard week={scheduledWeek} />
              <EarningsChartCard chart={chartData} tools={chartTools} />
              <OrdersByTypeCard data={byType} />
            </div>
          </div>
          <TechniciansTodayCard technicians={technicians} today={today} />
        </div>
      </ActionAnnouncer>
    </div>
  );
}
