import { BentoCard } from "@/components/flow/bento";
import { FreeSlot, PlanOrderCard } from "@/components/planning/plan-items";
import { PlanningToolbar } from "@/components/planning/planning-toolbar";
import type { DayPlan, DayRow } from "@/lib/planning/board";
import {
  assignLanes,
  clipInterval,
  isWorkday,
  occupiedInterval,
  WORKDAY,
  workdayBounds,
  type Interval,
} from "@/lib/planning/slots";
import { formatDayLong } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";
import { TruncatedText } from "@/components/flow/truncated-text";

const HOURS = Array.from(
  { length: WORKDAY.endHour - WORKDAY.startHour + 1 },
  (_, index) => WORKDAY.startHour + index,
);
const pad = (value: number) => String(value).padStart(2, "0");
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const countLabel = (n: number) => (n === 1 ? "1 orden" : `${n} órdenes`);

/* Columna fija + eje; con 390px la rejilla hace scroll horizontal propio. */
const GRID = "grid grid-cols-[8rem_minmax(38rem,1fr)] min-[561px]:grid-cols-[10rem_minmax(42rem,1fr)]";
const STICKY = "sticky left-0 z-10 bg-surface";

/*
 * Vista Día (§6.4): una franja por técnico activo + «Sin asignar» sobre el eje
 * de la jornada de referencia. Órdenes solapadas en carriles; huecos ≥ 1 h con
 * borde discontinuo. Las órdenes fuera de la jornada se listan bajo la franja.
 */
export function DayPlanView({
  plan,
  prevHref,
  nextHref,
  todayHref,
  tools,
}: {
  plan: DayPlan;
  prevHref: string;
  nextHref: string;
  todayHref: string;
  tools: React.ReactNode;
}) {
  const titleId = "planning-day-title";
  const bounds = workdayBounds(plan.date);
  const total = plan.rows.reduce((sum, row) => sum + row.orders.length, 0);

  return (
    <BentoCard span={4} featured aria-labelledby={titleId}>
      <PlanningToolbar
        titleId={titleId}
        title={capitalize(formatDayLong(plan.date))}
        unit="Día"
        prevHref={prevHref}
        nextHref={nextHref}
        reset={plan.date === plan.today ? null : { href: todayHref, label: "Hoy" }}
        tools={tools}
      />

      <p className="text-sm text-muted-foreground">
        {total === 0 ? "No hay órdenes programadas este día. " : `${countLabel(total)}. `}
        {isWorkday(plan.date)
          ? `Huecos libres de al menos 1 h en la jornada ${pad(WORKDAY.startHour)}:00–${WORKDAY.endHour}:00.`
          : "Fin de semana: fuera de la jornada de referencia, sin huecos libres."}
      </p>

      <div
        role="region"
        aria-label={`Planificación del ${formatDayLong(plan.date)}`}
        tabIndex={0}
        className="relative -mx-1 overflow-x-auto rounded-md p-1"
      >
        <div className={cn(GRID, "items-end pb-1")} aria-hidden="true">
          <span className={cn(STICKY, "h-full")} />
          <div className="relative h-5">
            {HOURS.map((hour, index) => (
              <span
                key={hour}
                className={cn(
                  "absolute top-0 font-mono text-[0.6875rem] text-muted-foreground tabular-nums",
                  index === 0 ? "" : index === HOURS.length - 1 ? "-translate-x-full" : "-translate-x-1/2",
                )}
                style={{ left: `${(index / (HOURS.length - 1)) * 100}%` }}
              >
                {pad(hour)}:00
              </span>
            ))}
          </div>
        </div>

        <ul className="flex flex-col gap-2">
          {plan.rows.map((row) => (
            <DayRowView key={row.row.id ?? "unassigned"} row={row} bounds={bounds} />
          ))}
        </ul>
      </div>
    </BentoCard>
  );
}

const LANE_REM = 3.25;

function DayRowView({ row, bounds }: { row: DayRow; bounds: Interval }) {
  const span = bounds.end - bounds.start;
  const placed = row.orders
    .map((order) => {
      const interval = occupiedInterval(order);
      return { order, clipped: interval ? clipInterval(interval, bounds) : null };
    });
  const inside = placed.filter((item): item is { order: (typeof placed)[number]["order"]; clipped: Interval } =>
    item.clipped !== null,
  );
  const outside = placed.filter((item) => item.clipped === null).map((item) => item.order);
  const { lanes, count } = assignLanes(inside.map((item) => item.clipped));
  const position = ({ start, end }: Interval) => ({
    left: `${((start - bounds.start) / span) * 100}%`,
    width: `${((end - start) / span) * 100}%`,
  });
  const name = row.row.id === null ? "Sin asignar" : row.row.name;
  const summary = `${name}${row.row.inactive ? " (inactivo)" : ""}: ${countLabel(row.orders.length)}${
    row.slots.length > 0 ? `, ${row.slots.length === 1 ? "1 hueco libre" : `${row.slots.length} huecos libres`}` : ""
  }`;

  return (
    <li aria-label={summary} className={cn(GRID, "items-stretch")}>
      <div className={cn(STICKY, "flex flex-col justify-center gap-0.5 pr-3")}>
        <TruncatedText
          text={name}
          className={cn("text-[0.8125rem] font-bold", row.row.id === null ? "text-err-fg" : "text-text-strong")}
        />
        <span className="text-[0.6875rem] text-muted-foreground tabular-nums">
          {row.row.inactive ? "Inactivo · " : ""}
          {countLabel(row.orders.length)}
        </span>
      </div>

      <div className="flex min-w-0 flex-col gap-1.5 rounded-md p-1.5 neo-inset">
        <div className="relative" style={{ height: `${count * LANE_REM}rem` }}>
          {/* Líneas de cada hora. */}
          {HOURS.slice(1, -1).map((hour, index) => (
            <span
              key={hour}
              aria-hidden="true"
              className="absolute inset-y-0 w-px bg-line"
              style={{ left: `${((index + 1) / (HOURS.length - 1)) * 100}%` }}
            />
          ))}
          <ol className="contents">
            {[
              ...inside.map((item, index) => ({ kind: "order" as const, start: item.clipped.start, item, index })),
              ...row.slots.map((slot) => ({ kind: "slot" as const, start: new Date(slot.start).getTime(), slot })),
            ]
              .sort((a, b) => a.start - b.start)
              .map((entry) =>
                entry.kind === "order" ? (
                  <li
                    key={entry.item.order.id}
                    className="absolute p-px"
                    style={{
                      ...position(entry.item.clipped),
                      top: `${lanes[entry.index] * LANE_REM}rem`,
                      height: `${LANE_REM}rem`,
                    }}
                  >
                    <PlanOrderCard order={entry.item.order} compact className="h-full" />
                  </li>
                ) : (
                  <li
                    key={entry.slot.start}
                    className="absolute inset-y-0 p-px"
                    style={position({ start: entry.start, end: new Date(entry.slot.end).getTime() })}
                  >
                    <FreeSlot slot={entry.slot} className="h-full" />
                  </li>
                ),
              )}
          </ol>
        </div>

        {outside.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[0.6875rem] font-semibold text-muted-foreground">Fuera de jornada:</span>
            <ul className="flex flex-wrap gap-1.5">
              {outside.map((order) => (
                <li key={order.id} className="w-40">
                  <PlanOrderCard order={order} compact />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </li>
  );
}
