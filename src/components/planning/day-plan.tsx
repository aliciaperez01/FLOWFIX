import { BentoCard } from "@/components/flow/bento";
import { PlanTimeline, WORKDAY_HOURS as HOURS } from "@/components/planning/plan-items";
import { PlanningToolbar } from "@/components/planning/planning-toolbar";
import type { DayPlan, DayRow } from "@/lib/planning/board";
import { isWorkday, WORKDAY, workdayBounds, type Interval } from "@/lib/planning/slots";
import { formatDayLong } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";
import { TruncatedText } from "@/components/flow/truncated-text";

const pad = (value: number) => String(value).padStart(2, "0");
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const countLabel = (n: number) => (n === 1 ? "1 orden" : `${n} órdenes`);

/*
 * Sin columna de nombres (#53): cada fila lleva su cabecera encima. La línea de
 * tiempo tiene un ancho mínimo; si no cabe (móvil, tablet con menú), la región
 * hace scroll horizontal propio y la cabecera queda fija a la izquierda.
 */
const MIN_WIDTH = "min-w-[36rem]";
const STICKY = "sticky left-0 z-10 bg-surface";

/*
 * Vista Día (§6.4): una franja por técnico activo + «Sin asignar» sobre el eje
 * de la jornada de referencia, en disposición compacta (#53): nombre arriba y
 * barras de una línea. Órdenes solapadas en carriles; huecos ≥ 1 h con borde
 * discontinuo. Las órdenes fuera de la jornada se listan bajo la franja.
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
        <div className={cn(MIN_WIDTH, "px-1 pb-0.5")} aria-hidden="true">
          <div className="relative h-4">
            {HOURS.map((hour, index) => (
              <span
                key={hour}
                className={cn(
                  "absolute top-0 font-mono text-[0.625rem] text-muted-foreground tabular-nums",
                  index === 0 ? "" : index === HOURS.length - 1 ? "-translate-x-full" : "-translate-x-1/2",
                )}
                style={{ left: `${(index / (HOURS.length - 1)) * 100}%` }}
              >
                {pad(hour)}:00
              </span>
            ))}
          </div>
        </div>

        <ul className={cn(MIN_WIDTH, "flex flex-col gap-1.5")}>
          {plan.rows.map((row) => (
            <DayRowView key={row.row.id ?? "unassigned"} row={row} bounds={bounds} />
          ))}
        </ul>
      </div>
    </BentoCard>
  );
}

/* Alto de cada carril de órdenes (barras de una línea). */
const LANE_REM = 1.375;

/* Cabecera (nombre y carga) encima y, debajo, la línea de tiempo a todo el ancho. */
function DayRowView({ row, bounds }: { row: DayRow; bounds: Interval }) {
  const name = row.row.id === null ? "Sin asignar" : row.row.name;
  const summary = `${name}${row.row.inactive ? " (inactivo)" : ""}: ${countLabel(row.orders.length)}${
    row.slots.length > 0 ? `, ${row.slots.length === 1 ? "1 hueco libre" : `${row.slots.length} huecos libres`}` : ""
  }`;

  return (
    <li aria-label={summary} className="flex flex-col gap-0.5">
      <div className={cn(STICKY, "flex w-fit max-w-[min(100%,20rem)] items-baseline gap-2 pr-2")}>
        <TruncatedText
          text={name}
          className={cn("text-xs font-bold", row.row.id === null ? "text-err-fg" : "text-text-strong")}
        />
        <span className="shrink-0 text-[0.6875rem] text-muted-foreground tabular-nums">
          {row.row.inactive ? "Inactivo · " : ""}
          {countLabel(row.orders.length)}
        </span>
      </div>
      <PlanTimeline orders={row.orders} slots={row.slots} bounds={bounds} laneRem={LANE_REM} />
    </li>
  );
}
