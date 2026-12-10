import type { Metadata } from "next";

import { CompletionChartCard } from "@/components/dashboard/completion-chart-card";
import { InProgressCard } from "@/components/dashboard/in-progress-card";
import { MonthBoard } from "@/components/dashboard/month-board";
import { PendingQueueCard } from "@/components/dashboard/pending-queue-card";
import { ScheduledWeekCard } from "@/components/dashboard/scheduled-week-card";
import { WeekBoard } from "@/components/dashboard/week-board";
import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { SegmentedLinks } from "@/components/flow/filters";
import { requireRole } from "@/lib/auth/session";
import {
  getCompletionChart,
  getDashboardSummary,
  getMonthBoard,
  getWeekBoard,
  parseChartParam,
  type ChartRange,
} from "@/lib/dashboard/queries";
import {
  monthOfKey,
  parseMonthParam,
  parseWeekParam,
  startOfWeekKey,
  zonedTodayKey,
} from "@/lib/work-orders/dates";

/* El título también va tras el guard: si fuera estático, saldría en el <head> para otros roles. */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("admin");
  return { title: "Panel" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/*
 * Panel del admin (§6.4, #41). El guard va en la página y no solo en el
 * layout: Next renderiza la página en paralelo al layout, así que sin él su
 * contenido llegaría en el RSC payload antes de la redirección (RN-05).
 * Indicadores (compactos en escritorio) → pendientes → calendario a todo el ancho.
 * Móvil: el mismo orden.
 * Calendario: Semana por `?week=YYYY-MM-DD` (se normaliza a su lunes) o Mes
 * por `?view=month&month=YYYY-MM`. Gráfico: `?chart=day|week|month` (se
 * conservan los demás parámetros al cambiarlo).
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
  const view = (Array.isArray(params.view) ? params.view[0] : params.view) === "month" ? "month" : "week";
  const monday = parseWeekParam(params.week, today);
  const month = parseMonthParam(params.month, today);
  const chart = parseChartParam(params.chart);
  const chartSuffix = chart === "day" ? "" : `&chart=${chart}`;

  /* Al cambiar de vista se conserva la referencia: hoy si cae dentro; si no, el inicio. */
  const weekOfMonth =
    monthOfKey(today) === month ? startOfWeekKey(today) : startOfWeekKey(`${month}-01`);
  const monthOfWeek =
    startOfWeekKey(today) === monday ? monthOfKey(today) : monthOfKey(monday);
  const tools = (
    <SegmentedLinks
      label="Vista del calendario"
      items={[
        {
          key: "week",
          href: `/dashboard?week=${view === "week" ? monday : weekOfMonth}${chartSuffix}`,
          label: "Semana",
          current: view === "week",
        },
        {
          key: "month",
          href: `/dashboard?view=month&month=${view === "month" ? month : monthOfWeek}${chartSuffix}`,
          label: "Mes",
          current: view === "month",
        },
      ]}
    />
  );

  /* Selector del gráfico: cambia `chart` y conserva `week`, `view` y `month`. */
  const chartHref = (range: ChartRange) => {
    const query = new URLSearchParams();
    for (const key of ["view", "week", "month"]) {
      const value = params[key];
      const first = Array.isArray(value) ? value[0] : value;
      if (first) query.set(key, first);
    }
    if (range !== "day") query.set("chart", range);
    const text = query.toString();
    return text ? `/dashboard?${text}` : "/dashboard";
  };
  const chartTools = (
    <SegmentedLinks
      label="Periodo del gráfico"
      items={(["day", "week", "month"] as const).map((range) => ({
        key: range,
        href: chartHref(range),
        label: { day: "Día", week: "Semana", month: "Mes" }[range],
        current: range === chart,
      }))}
    />
  );

  /* «Programadas · semana» (semana actual) reutiliza getWeekBoard; si el calendario ya la muestra, una sola lectura. */
  const currentMonday = startOfWeekKey(today);
  const calendarIsCurrentWeek = view === "week" && monday === currentMonday;
  const [summary, calendar, chartData, currentWeek] = await Promise.all([
    getDashboardSummary(today),
    view === "month" ? getMonthBoard(month, today) : getWeekBoard(monday, today),
    getCompletionChart(chart, today),
    calendarIsCurrentWeek ? null : getWeekBoard(currentMonday, today),
  ]);
  const scheduledWeek = currentWeek ?? (calendar as Awaited<ReturnType<typeof getWeekBoard>>);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold text-text-strong">Panel</h1>
        <p className="text-sm text-muted-foreground">Resumen de la operación.</p>
      </header>
      <ActionAnnouncer>
        <div className="flex flex-col gap-5">
          <div className="grid items-start gap-5 min-[561px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <InProgressCard inProgress={summary.inProgress} />
            <div className="flex min-w-0 flex-col gap-5">
              <ScheduledWeekCard week={scheduledWeek} />
              <CompletionChartCard chart={chartData} tools={chartTools} />
            </div>
          </div>
          <div className="flex flex-col">
            <PendingQueueCard pending={summary.pending} technicians={summary.technicians} />
          </div>
          {/* Clave por vista: el cambio Semana/Mes entra con un fundido breve. */}
          <div
            key={view}
            className="flex flex-col animate-in fade-in-0 slide-in-from-bottom-1 duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]"
          >
            {"month" in calendar ? (
              <MonthBoard data={calendar} tools={tools} />
            ) : (
              <WeekBoard week={calendar} tools={tools} />
            )}
          </div>
        </div>
      </ActionAnnouncer>
    </div>
  );
}
