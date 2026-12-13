import type { Metadata } from "next";

import { WeekBoard } from "@/components/dashboard/week-board";
import { DayAvailabilityCard, WeekAvailabilityCard } from "@/components/planning/availability-chart";
import { DayPlanView } from "@/components/planning/day-plan";
import { PlanningViewSwitch } from "@/components/planning/planning-toolbar";
import { TechnicianPlanView } from "@/components/planning/technician-plan";
import { WorkloadChartCard } from "@/components/planning/workload-chart";
import { requireRole } from "@/lib/auth/session";
import {
  buildDayPlan,
  buildTechnicianPlan,
  buildWeekPlan,
  parseViewParam,
  type PlanningView,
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

const dayHref = (date: string) => `/planning?view=day&date=${date}`;
const weekHref = (monday: string) => `/planning?week=${monday}`;
const technicianHref = (monday: string) => `/planning?view=technician&week=${monday}`;

/*
 * Planificación (F-PLAN-1, §6.4). Vista por `?view=day|week|technician`
 * (Semana por defecto); Día usa `?date=YYYY-MM-DD` y Semana/Técnico
 * `?week=YYYY-MM-DD` (se normaliza a su lunes). Guard en la página y en la
 * consulta (RN-05); las órdenes se leen filtradas por rango en la BD.
 * Gráficos de Carga y Disponibilidad (F-PLAN-2, #42) del mismo rango y plan.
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

  const source = await getPlanningSource(date ?? monday, date ? 1 : 7);

  let calendar: React.ReactNode;
  let charts: React.ReactNode;
  if (date) {
    const plan = buildDayPlan(date, today, source.technicians, source.orders);
    calendar = (
      <DayPlanView
        plan={plan}
        prevHref={dayHref(addDaysToKey(date, -1))}
        nextHref={dayHref(addDaysToKey(date, 1))}
        todayHref={dayHref(today)}
        tools={tools}
      />
    );
    charts = (
      <>
        <WorkloadChartCard chart={dayWorkload(plan)} rangeLabel="este día" />
        <DayAvailabilityCard data={dayAvailability(plan)} />
      </>
    );
  } else {
    /* Semana y Técnico comparten los gráficos: se resumen sobre el plan por técnico. */
    const plan = buildTechnicianPlan(monday, today, source.technicians, source.orders);
    calendar =
      view === "technician" ? (
        <TechnicianPlanView
          plan={plan}
          prevHref={technicianHref(addDaysToKey(monday, -7))}
          nextHref={technicianHref(addDaysToKey(monday, 7))}
          currentHref={technicianHref(startOfWeekKey(today))}
          tools={tools}
        />
      ) : (
        <WeekBoard week={buildWeekPlan(monday, today, source.orders)} basePath="/planning" tools={tools} />
      );
    charts = (
      <>
        <WorkloadChartCard chart={weekWorkload(plan)} rangeLabel="de lunes a viernes" />
        <WeekAvailabilityCard data={weekAvailability(plan)} />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold text-text-strong">Planificación</h1>
        <p className="text-sm text-muted-foreground">
          Órdenes programadas por día, semana y técnico, con los huecos libres de la jornada.
        </p>
      </header>

      {/*
        Columna lateral bento (#42) por el ancho del contenido (@container), solo
        cuando el calendario sigue cabiendo a su lado (la vista Técnico necesita
        ~45rem); por debajo, los gráficos van debajo, en una columna. El
        calendario va envuelto para que su `span` del bento no cree columnas.
      */}
      <div className="@container">
        <div className="grid gap-5 @min-[61.5rem]:grid-cols-[minmax(0,1fr)_15rem]">
          <div className="flex min-w-0 flex-col">{calendar}</div>
          <aside aria-label="Gráficos de la planificación" className="flex min-w-0 flex-col gap-5">
            {charts}
          </aside>
        </div>
      </div>
    </div>
  );
}
