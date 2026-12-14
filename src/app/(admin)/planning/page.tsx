import type { Metadata } from "next";

import { WeekBoard } from "@/components/dashboard/week-board";
import { DayAvailabilityCard, WeekAvailabilityCard } from "@/components/planning/availability-chart";
import { DayPlanView } from "@/components/planning/day-plan";
import { ExpandableRowsProvider } from "@/components/planning/planning-rows";
import { PlanningStateFilter, PlanningViewSwitch } from "@/components/planning/planning-toolbar";
import { TechnicianPlanView } from "@/components/planning/technician-plan";
import { WorkloadChartCard } from "@/components/planning/workload-chart";
import { requireRole } from "@/lib/auth/session";
import {
  buildDayPlan,
  buildTechnicianPlan,
  buildWeekPlan,
  filterRows,
  parseStateParam,
  parseViewParam,
  TECHNICIAN_STATES,
  type PlanningView,
  type TechnicianState,
} from "@/lib/planning/board";
import { dayAvailability, dayWorkload, weekAvailability, weekWorkload } from "@/lib/planning/charts";
import { getPlanningSource } from "@/lib/planning/queries";
import {
  addDaysToKey,
  parseDateParam,
  parseWeekParam,
  startOfWeekKey,
  zonedTodayKey,
} from "@/lib/work-orders/dates";

/* El título también va tras el guard: si fuera estático, saldría en el <head> para otros roles. */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("admin");
  return { title: "Planificación" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/* `?status=` (filtro de técnicos, #65) se conserva al cambiar de vista o de fecha. */
const GRID = "grid gap-5 @min-[61.5rem]:grid-cols-[minmax(0,1fr)_15rem]";
const withState = (href: string, state: TechnicianState | null) => (state ? `${href}&status=${state}` : href);

/*
 * Planificación (F-PLAN-1, §6.4). Vista por `?view=day|week|technician`
 * (Semana por defecto); Día usa `?date=YYYY-MM-DD` y Semana/Técnico
 * `?week=YYYY-MM-DD` (se normaliza a su lunes). Guard en la página y en la
 * consulta (RN-05); las órdenes se leen filtradas por rango en la BD.
 * Gráficos de Carga y Disponibilidad (F-PLAN-2, #42) del mismo rango y plan.
 * Desde #65 (F-PLAN-3): turnos reales, 7 días, tarjeta de técnico con estado,
 * filtro `?status=working|available|rest` y lista plegada en Día y Técnico.
 */
export default async function PlanningPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const params = await searchParams;
  /* «Hoy» en Europe/Madrid, tras leer la petición (datos dinámicos). */
  const today = zonedTodayKey();
  const view = parseViewParam(params.view);
  const state = parseStateParam(params.status);
  const dayHref = (day: string, filter = state) => withState(`/planning?view=day&date=${day}`, filter);
  const weekHref = (week: string) => withState(`/planning?week=${week}`, state);
  const technicianHref = (week: string, filter = state) => withState(`/planning?view=technician&week=${week}`, filter);

  const date = view === "day" ? parseDateParam(params.date, today) : null;
  const monday = date ? startOfWeekKey(date) : parseWeekParam(params.week, today);
  /* Al cambiar de vista se conserva la referencia: el día, o hoy si cae en la semana. */
  const anchorDay = date ?? (startOfWeekKey(today) === monday ? today : monday);
  const hrefs: Record<PlanningView, string> = {
    day: dayHref(anchorDay),
    week: weekHref(monday),
    technician: technicianHref(monday),
  };
  const tools = <PlanningViewSwitch view={view} hrefs={hrefs} />;
  const filterHref = (filter: TechnicianState | null) =>
    date ? dayHref(date, filter) : technicianHref(monday, filter);
  const filter = (
    <PlanningStateFilter
      current={state}
      hrefs={{
        all: filterHref(null),
        ...(Object.fromEntries(TECHNICIAN_STATES.map((option) => [option, filterHref(option)])) as Record<
          TechnicianState,
          string
        >),
      }}
    />
  );

  const source = await getPlanningSource(date ?? monday, date ? 1 : 7);

  let calendar: React.ReactNode;
  let charts: React.ReactNode;
  /* Técnicos de la lista filtrada (Día y Técnico): el «Ver todos» pliega filas y Disponibilidad a la vez. */
  let rows: { total: number; activeLimit: number } | null = null;
  if (date) {
    const plan = buildDayPlan(date, today, source.technicians, source.orders);
    rows = filterRows(plan.rows, state);
    calendar = (
      <DayPlanView
        plan={plan}
        prevHref={dayHref(addDaysToKey(date, -1))}
        nextHref={dayHref(addDaysToKey(date, 1))}
        todayHref={dayHref(today)}
        tools={tools}
        state={state}
        filter={filter}
      />
    );
    charts = (
      <>
        <WorkloadChartCard chart={dayWorkload(plan, state)} rangeLabel="este día" filtered={state !== null} />
        <DayAvailabilityCard data={dayAvailability(plan)} state={state} limit={filterRows(plan.rows, state).activeLimit} />
      </>
    );
  } else {
    /* Semana y Técnico comparten los gráficos: se resumen sobre el plan por técnico. */
    const plan = buildTechnicianPlan(monday, today, source.technicians, source.orders);
    if (view === "technician") rows = filterRows(plan.rows, state);
    calendar =
      view === "technician" ? (
        <TechnicianPlanView
          plan={plan}
          prevHref={technicianHref(addDaysToKey(monday, -7))}
          nextHref={technicianHref(addDaysToKey(monday, 7))}
          currentHref={technicianHref(startOfWeekKey(today))}
          tools={tools}
          state={state}
          filter={filter}
        />
      ) : (
        <WeekBoard week={buildWeekPlan(monday, today, source.orders)} basePath="/planning" tools={tools} />
      );
    charts = (
      <>
        <WorkloadChartCard chart={weekWorkload(plan)} rangeLabel="esta semana" />
        {view === "technician" ? (
          <WeekAvailabilityCard data={weekAvailability(plan)} state={state} limit={filterRows(plan.rows, state).activeLimit} />
        ) : (
          <WeekAvailabilityCard data={weekAvailability(plan)} />
        )}
      </>
    );
  }

  const content = (
    <>
      <div className="flex min-w-0 flex-col">{calendar}</div>
      <aside aria-label="Gráficos de la planificación" className="flex min-w-0 flex-col gap-5">
        {charts}
      </aside>
    </>
  );

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold text-text-strong">Planificación</h1>
        <p className="text-sm text-muted-foreground">
          Órdenes programadas por día, semana y técnico, con los huecos libres dentro del turno de cada técnico.
        </p>
      </header>

      {/*
        Columna lateral bento (#42) por el ancho del contenido (@container), solo
        cuando el calendario sigue cabiendo a su lado (la vista Técnico necesita
        ~45rem); por debajo, los gráficos van debajo, en una columna. El
        calendario va envuelto para que su `span` del bento no cree columnas.
      */}
      <div className="@container">
        {rows === null ? (
          <div className={GRID}>{content}</div>
        ) : (
          <ExpandableRowsProvider total={rows.total} className={GRID}>
            {content}
          </ExpandableRowsProvider>
        )}
      </div>
    </div>
  );
}
