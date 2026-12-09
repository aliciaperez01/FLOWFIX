import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";

import { BentoCard } from "@/components/flow/bento";
import { PRIORITY_LABEL, PRIORITY_VAR, PriorityScale } from "@/components/flow/priority";
import { STATUS_LABEL } from "@/components/flow/status-badge";
import { Button } from "@/components/ui/button";
import type { DashboardOrder, WeekBoardData } from "@/lib/dashboard/queries";
import {
  addDaysToKey,
  formatDayLong,
  formatDayShort,
  formatTime,
  formatWeekRange,
  startOfWeekKey,
  type WeekColumn,
} from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";
import { TruncatedText } from "@/components/flow/truncated-text";

/*
 * Orden de un día. Planificación (#32) añade `continued` en los días de
 * continuación de una orden de varios días («En proceso») y `dayStart`, la
 * hora en que empieza a ocupar ese día; el panel no los usa.
 */
type BoardOrder = DashboardOrder & { continued?: boolean; dayStart?: string | null };
type Day = WeekColumn<BoardOrder>;

/* Columnas según los días visibles (5 laborables + sábado/domingo con órdenes). */
const COLUMNS: Record<number, string> = {
  5: "grid-cols-[repeat(5,minmax(10.5rem,1fr))]",
  6: "grid-cols-[repeat(6,minmax(10.5rem,1fr))]",
  7: "grid-cols-[repeat(7,minmax(10.5rem,1fr))]",
};

/* Escritorio/tablet: a partir de 7 órdenes la lista del día hace scroll propio. */
const SCROLL_AFTER = 6;
/* Móvil: órdenes visibles por día antes de «+N más». */
const MOBILE_VISIBLE = 3;

const countLabel = (n: number) => (n === 1 ? "1 orden" : `${n} órdenes`);
const dayLabel = (day: Day) =>
  `${formatDayLong(day.date)}${day.isToday ? " (hoy)" : ""}: ${countLabel(day.items.length)}`;

/*
 * Semana (§6.4), solo lectura: navegación anterior/siguiente por `?week=`,
 * leyenda de prioridad, una columna hundida por día con su carga y las
 * órdenes enlazadas al detalle. Sin huecos libres ni selector de vista
 * (Planificación, #32, lo reutiliza con su `basePath` y sus controles en `tools`).
 * ≥ 561px: columnas por día. ≤ 560px: lista vertical de días desde hoy.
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
  const href = (offsetWeeks: number) => `${basePath}?week=${addDaysToKey(monday, offsetWeeks * 7)}`;
  const isCurrent = monday === startOfWeekKey(today);
  const max = Math.max(1, ...days.map((day) => day.items.length));
  const total = days.reduce((sum, day) => sum + day.items.length, 0);
  const titleId = "week-board-title";
  const regionLabel = `Órdenes de la ${formatWeekRange(monday).toLowerCase()}`;

  return (
    <BentoCard span={4} featured aria-labelledby={titleId}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Button asChild variant="neo" size="icon-sm">
            <Link href={href(-1)} aria-label="Semana anterior">
              <ChevronLeft aria-hidden="true" />
            </Link>
          </Button>
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">Planificación</p>
            {/* En móvil cabe en una línea: «Semana del» queda solo para el lector de pantalla. */}
            <h2 id={titleId} className="text-base font-semibold whitespace-nowrap text-text-strong min-[561px]:text-lg">
              <span className="max-[560px]:sr-only">Semana del </span>
              {formatWeekRange(monday).replace(/^Semana del /, "")}
            </h2>
          </div>
          <Button asChild variant="neo" size="icon-sm">
            <Link href={href(1)} aria-label="Semana siguiente">
              <ChevronRight aria-hidden="true" />
            </Link>
          </Button>
          {isCurrent ? null : (
            <Button asChild variant="ghost" size="sm">
              <Link href={basePath}>Esta semana</Link>
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <PriorityScale />
          {tools}
        </div>
      </div>

      {total === 0 ? (
        <p className="text-sm text-muted-foreground">No hay órdenes programadas esta semana.</p>
      ) : null}

      {/* Escritorio y tablet: una columna por día, cada una con su propia altura. */}
      <div
        role="region"
        aria-label={regionLabel}
        tabIndex={0}
        className="-mx-1 overflow-x-auto p-1 max-[560px]:hidden"
      >
        <ol className={cn("grid items-start gap-3", COLUMNS[days.length])}>
          {days.map((day) => (
            <li
              key={day.date}
              aria-label={dayLabel(day)}
              data-today={day.isToday || undefined}
              className={cn(
                "flex min-w-0 flex-col gap-2 rounded-md p-2.5 neo-inset",
                day.isToday && "outline-2 -outline-offset-2 outline-accent",
              )}
            >
              <DayHeader day={day} max={max} />
              {day.items.length > 0 ? (
                <OrderList
                  orders={day.items}
                  label={day.items.length > SCROLL_AFTER ? `Órdenes del ${formatDayLong(day.date)}` : undefined}
                  className={
                    day.items.length > SCROLL_AFTER
                      ? "max-h-[28rem] overflow-y-auto rounded-sm p-0.5 pr-1"
                      : undefined
                  }
                />
              ) : (
                <EmptyDay />
              )}
            </li>
          ))}
        </ol>
      </div>

      {/* Móvil: días apilados desde hoy; los pasados, plegados al final. */}
      <MobileWeek days={days} today={today} isCurrent={isCurrent} max={max} label={regionLabel} />
    </BentoCard>
  );
}

function MobileWeek({
  days,
  today,
  isCurrent,
  max,
  label,
}: {
  days: Day[];
  today: string;
  isCurrent: boolean;
  max: number;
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
    <div role="region" aria-label={label} className="flex flex-col gap-3 min-[561px]:hidden">
      {upcoming.length > 0 ? <MobileDayList days={upcoming} max={max} /> : null}
      {past.length > 0 ? (
        <details className="group rounded-md neo-inset">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-md px-3.5 py-3 text-[0.8125rem] [&::-webkit-details-marker]:hidden">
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
            <MobileDayList days={past} max={max} />
          </div>
        </details>
      ) : null}
    </div>
  );
}

function MobileDayList({ days, max }: { days: Day[]; max: number }) {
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
              "flex min-w-0 flex-col gap-2 rounded-md p-2.5 neo-inset",
              day.isToday && "outline-2 -outline-offset-2 outline-accent",
            )}
          >
            <DayHeader day={day} max={max} />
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

function DayHeader({ day, max }: { day: Day; max: number }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-2 px-1 pt-0.5">
        <span className="text-[0.8125rem] font-bold text-text-strong">{formatDayShort(day.date)}</span>
        <span className="text-[0.6875rem] text-muted-foreground tabular-nums">
          {day.isToday ? (
            <span className="mr-1.5 font-bold tracking-widest text-struct uppercase">Hoy</span>
          ) : null}
          {countLabel(day.items.length)}
        </span>
      </div>
      <div aria-hidden="true" className="mx-1 h-1 overflow-hidden rounded-full bg-line">
        <span
          className="block h-full bg-[linear-gradient(90deg,var(--struct),var(--accent))]"
          style={{ width: `${(day.items.length / max) * 100}%` }}
        />
      </div>
    </>
  );
}

function EmptyDay() {
  return <p className="px-1 py-2 text-xs text-muted-foreground">Sin órdenes</p>;
}

/* Con `label`, la lista es una región desplazable accesible con teclado. */
function OrderList({
  orders,
  label,
  className,
}: {
  orders: BoardOrder[];
  label?: string;
  className?: string;
}) {
  return (
    <ul
      className={cn("flex flex-col gap-2", className)}
      {...(label ? { tabIndex: 0, "aria-label": label } : {})}
    >
      {orders.map((order) => (
        <li key={order.id}>
          <WeekOrderCard order={order} />
        </li>
      ))}
    </ul>
  );
}

/* Tarjeta de orden: hora, técnico o «Sin asignar», cliente, título y franja de prioridad. */
function WeekOrderCard({ order }: { order: BoardOrder }) {
  const urgent = order.priority === "urgent";

  return (
    <Link
      href={`/work-orders/${order.id}`}
      data-priority={order.priority}
      data-urgent={urgent || undefined}
      data-continued={order.continued || undefined}
      className={cn(
        "grid min-w-0 gap-0.5 rounded-sm border-l-4 border-(--p) bg-panel py-2 pr-2.5 pl-3 text-xs transition-colors hover:bg-hover-row",
        PRIORITY_VAR[order.priority],
        urgent &&
          "bg-[color-mix(in_srgb,var(--p-urgent)_12%,var(--panel))] outline-2 -outline-offset-2 outline-p-urgent hover:bg-[color-mix(in_srgb,var(--p-urgent)_18%,var(--panel))]",
      )}
    >
      <span className="flex justify-between gap-1.5 font-mono text-[0.6875rem] text-muted-foreground">
        <span className="flex min-w-0 items-center gap-1.5 tabular-nums">
          {order.continued ? (
            <span className="shrink-0 rounded-full bg-line px-1.5 font-sans text-[0.625rem] font-bold tracking-wide text-text-strong uppercase">
              En proceso
            </span>
          ) : null}
          {order.dayStart
            ? formatTime(order.dayStart)
            : order.continued || !order.scheduled_start
              ? order.continued
                ? null
                : "—"
              : formatTime(order.scheduled_start)}
        </span>
        {order.technician_name ? (
          <TruncatedText text={order.technician_name} />
        ) : (
          <span className="font-semibold text-err-fg">Sin asignar</span>
        )}
      </span>
      <TruncatedText text={order.client_name} className="font-semibold text-text-strong" side="right" />
      <TruncatedText text={order.title} className="text-text" side="bottom" />
      <span className="sr-only">
        {`. Prioridad ${PRIORITY_LABEL[order.priority].toLowerCase()}. ${STATUS_LABEL[order.status]}. ${order.code}`}
      </span>
    </Link>
  );
}
