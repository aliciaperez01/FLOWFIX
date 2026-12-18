import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";

import { BentoCard } from "@/components/flow/bento";
import { PriorityScale } from "@/components/flow/priority";
import { StatusLegend } from "@/components/flow/status-badge";
import { Button } from "@/components/ui/button";
import type { WeekBoardData } from "@/lib/dashboard/queries";
import {
  addDaysToKey,
  formatDayShort,
  formatWeekRange,
  startOfWeekKey,
  weekdayIndex,
} from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";
import { CalendarDialogProvider } from "./calendar-dialog";
import { countLabel, dayLabel, type BoardDay } from "./day-labels";
import { DayHeader, DayOrders, EmptyDay, OrderList, WeekendNotice } from "./day-parts";

type Day = BoardDay;

/* Lista de días (contenido < 44rem): órdenes visibles por día antes de «+N más». */
const MOBILE_VISIBLE = 3;

const isWeekend = (day: Day) => weekdayIndex(day.date) >= 5;

/*
 * Semana (§6.4, #41), compartida por el panel y Planificación (#32, con su
 * `basePath` y sus controles en `tools`): navegación por `?week=`, leyendas de
 * prioridad y estado, y una columna hundida por día laborable con su avance y
 * hasta 4 órdenes (el resto, y el fin de semana, en el modal del día).
 * Según el ancho del contenido en rem (@container): ≥ 44rem, columnas que se
 * reparten el ancho; por debajo, lista vertical de días desde hoy, sin scroll
 * horizontal (§6.5).
 */
export function WeekBoard({
  week,
  basePath = "/dashboard",
  tools,
}: {
  week: Omit<WeekBoardData, "days"> & { days: Day[] };
  basePath?: string;
  tools?: React.ReactNode;
}) {
  const { monday, today, days } = week;
  const workdays = days.filter((day) => !isWeekend(day));
  const weekend = days.filter(isWeekend);
  const href = (offsetWeeks: number) => `${basePath}?week=${addDaysToKey(monday, offsetWeeks * 7)}`;
  const isCurrent = monday === startOfWeekKey(today);
  const total = days.reduce((sum, day) => sum + day.items.length, 0);
  const titleId = "week-board-title";
  const regionLabel = `Órdenes de la ${formatWeekRange(monday).toLowerCase()}`;

  return (
    <BentoCard span={4} featured aria-labelledby={titleId}>
      <CalendarDialogProvider days={days}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <div className="flex min-w-0 items-center gap-2.5 @max-[16rem]:flex-wrap">
              <Button asChild variant="neo" size="icon-sm">
                <Link href={href(-1)} aria-label="Semana anterior">
                  <ChevronLeft aria-hidden="true" />
                </Link>
              </Button>
              <div className="min-w-0 @max-[16rem]:order-first @max-[16rem]:basis-full">
                {/* En móvil cabe en una línea: «Semana del» queda solo para el lector de pantalla. */}
                <h2 id={titleId} className="text-base font-semibold text-text-strong min-[561px]:text-lg">
                  <span className="max-[560px]:sr-only">Semana del </span>
                  {formatWeekRange(monday).replace(/^Semana del /, "")}
                </h2>
              </div>
              <Button asChild variant="neo" size="icon-sm">
                <Link href={href(1)} aria-label="Semana siguiente">
                  <ChevronRight aria-hidden="true" />
                </Link>
              </Button>
            </div>
            {isCurrent ? null : (
              <Button asChild variant="ghost" size="sm">
                <Link href={basePath}>Esta semana</Link>
              </Button>
            )}
            <WeekendNotice days={weekend} />
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
            <PriorityScale className="min-w-0" />
            <StatusLegend />
            {tools}
          </div>
        </div>

        {total === 0 ? (
          <p className="text-sm text-muted-foreground">No hay órdenes programadas esta semana.</p>
        ) : null}

        {/* Escritorio: una columna por día laborable, cada una con su propia altura. */}
        <div
          role="region"
          aria-label={regionLabel}
          tabIndex={0}
          className="-mx-1 hidden p-1 @min-[44rem]:block"
        >
          <ol className="grid grid-cols-[repeat(5,minmax(0,1fr))] items-start gap-2.5">
            {workdays.map((day) => (
              <li
                key={day.date}
                aria-label={dayLabel(day)}
                data-today={day.isToday || undefined}
                className={cn(
                  "flex min-w-0 flex-col gap-2 rounded-md p-2 neo-inset",
                  day.isToday && "outline-2 -outline-offset-2 outline-accent",
                )}
              >
                <DayHeader day={day} />
                <DayOrders day={day} />
              </li>
            ))}
          </ol>
        </div>

        {/* Móvil y tablet: días laborables apilados desde hoy; los pasados, plegados al final. */}
        <MobileWeek days={workdays} today={today} isCurrent={isCurrent} label={regionLabel} />
      </CalendarDialogProvider>
    </BentoCard>
  );
}

function MobileWeek({
  days,
  today,
  isCurrent,
  label,
}: {
  days: Day[];
  today: string;
  isCurrent: boolean;
  label: string;
}) {
  const upcoming = isCurrent ? days.filter((day) => day.date >= today) : days;
  const past = isCurrent ? days.filter((day) => day.date < today) : [];
  const pastCount = past.reduce((sum, day) => sum + day.items.length, 0);
  const pastRange =
    past.length === 0
      ? ""
      : past.length === 1
        ? formatDayShort(past[0].date)
        : `${formatDayShort(past[0].date)} – ${formatDayShort(past[past.length - 1].date)}`;

  return (
    <div role="region" aria-label={label} className="flex flex-col gap-3 @min-[44rem]:hidden">
      {upcoming.length > 0 ? <MobileDayList days={upcoming} /> : null}
      {past.length > 0 ? (
        <details className="group rounded-md neo-inset">
          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 rounded-md px-3.5 py-3 text-[0.8125rem] [&::-webkit-details-marker]:hidden">
            <span className="font-bold text-text-strong">
              <span className="sr-only">Días pasados: </span>
              {pastRange}
            </span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
              {countLabel(pastCount)}
              <ChevronDown
                aria-hidden="true"
                className="size-4 transition-transform group-open:rotate-180"
              />
            </span>
          </summary>
          <div className="px-2.5 pb-2.5">
            <MobileDayList days={past} />
          </div>
        </details>
      ) : null}
    </div>
  );
}

function MobileDayList({ days }: { days: Day[] }) {
  return (
    <ol className="flex flex-col gap-3">
      {days.map((day) => {
        const visible = day.items.slice(0, MOBILE_VISIBLE);
        const rest = day.items.slice(MOBILE_VISIBLE);
        return (
          <li
            key={day.date}
            aria-label={dayLabel(day)}
            data-today={day.isToday || undefined}
            className={cn(
              "flex min-w-0 flex-col gap-2 rounded-md p-[min(0.625rem,3.2vw)] neo-inset",
              day.isToday && "outline-2 -outline-offset-2 outline-accent",
            )}
          >
            <DayHeader day={day} />
            {visible.length > 0 ? <OrderList orders={visible} /> : <EmptyDay />}
            {rest.length > 0 ? (
              <details className="group flex flex-col">
                <summary className="cursor-pointer list-none rounded-sm px-1 py-1.5 text-xs font-semibold text-struct hover:underline [&::-webkit-details-marker]:hidden">
                  <span className="group-open:hidden">+{rest.length} más</span>
                  <span className="hidden group-open:inline">Ver menos</span>
                </summary>
                <OrderList orders={rest} className="mt-1" />
              </details>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
