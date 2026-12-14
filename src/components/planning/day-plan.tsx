import { BentoCard } from "@/components/flow/bento";
import { AXIS_HOURS as HOURS, OutsideOrders, PlanTimeline } from "@/components/planning/plan-items";
import { ExpandableRows } from "@/components/planning/planning-rows";
import { PlanningLegend, PlanningNote, PlanningToolbar } from "@/components/planning/planning-toolbar";
import { EXTRA_ROW_CLASS, TECHNICIAN_STATE, TechnicianCard } from "@/components/planning/technician-card";
import { COLLAPSED_ROWS, filterRows, type DayPlan, type DayRow, type TechnicianState } from "@/lib/planning/board";
import { axisBounds, type Interval } from "@/lib/planning/slots";
import { SHIFT_LABEL } from "@/lib/shifts/shifts";
import { formatDayLong } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";
import { AVAILABILITY_LIST_ID } from "@/components/planning/availability-chart";
import { WORKLOAD_LIST_ID } from "@/components/planning/workload-chart";

/* Se mantiene la exportación desde aquí (la usan los tests de #65). */
export { filterRows };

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
 * Vista Día (§6.4, F-PLAN-3): una franja por técnico + «Sin asignar» sobre el
 * eje 7:00–22:00, en disposición compacta (#53). Cada fila lleva encima la
 * tarjeta del técnico con su estado (#65); huecos ≥ 1 h dentro de su turno con
 * borde discontinuo. Filtro por estado y lista plegada a 6 técnicos.
 */
export function DayPlanView({
  plan,
  prevHref,
  nextHref,
  todayHref,
  tools,
  state,
  filter,
}: {
  plan: DayPlan;
  prevHref: string;
  nextHref: string;
  todayHref: string;
  tools: React.ReactNode;
  state: TechnicianState | null;
  filter: React.ReactNode;
}) {
  const titleId = "planning-day-title";
  const regionId = "planning-day-rows";
  const bounds = axisBounds(plan.date);
  const total = plan.rows.reduce((sum, row) => sum + row.orders.length, 0);
  const { technicians, inactive, unassigned, activeLimit } = filterRows(plan.rows, state);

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

      <ExpandableRows
        controls={`${regionId} ${WORKLOAD_LIST_ID} ${AVAILABILITY_LIST_ID}`}
        toolbar={
          <>
            {filter}
            <PlanningNote>
              {total === 0 ? "No hay órdenes programadas este día. " : `${countLabel(total)}. `}
              Huecos libres de al menos 1 h dentro del turno.
            </PlanningNote>
            <PlanningLegend />
          </>
        }
      >
      <div
        id={regionId}
        role="region"
        aria-label={`Planificación del ${formatDayLong(plan.date)}`}
        tabIndex={0}
        className="relative -mx-1 overflow-x-auto rounded-md p-1"
      >
        <div className={cn(MIN_WIDTH, "px-1 pb-0.5")} aria-hidden="true">
          <div className="relative h-4">
            {/* Eje de 15 h (#65): una etiqueta cada 2 h para que no se solapen; las líneas siguen siendo horarias. */}
            {HOURS.filter((_, index) => index % 2 === 0).map((hour) => (
              <span
                key={hour}
                className={cn(
                  "absolute top-0 font-mono text-[0.625rem] text-muted-foreground tabular-nums",
                  hour === HOURS[0] ? "" : hour === HOURS[HOURS.length - 1] ? "-translate-x-full" : "-translate-x-1/2",
                )}
                style={{ left: `${((hour - HOURS[0]) / (HOURS[HOURS.length - 1] - HOURS[0])) * 100}%` }}
              >
                {pad(hour)}:00
              </span>
            ))}
          </div>
        </div>

        <ul className={cn(MIN_WIDTH, "flex flex-col gap-1.5")}>
          {technicians.length === 0 ? (
            <li className="py-2 text-sm text-muted-foreground">
              {state ? `Ningún técnico en estado «${TECHNICIAN_STATE[state].label}» este día.` : "No hay técnicos activos."}
            </li>
          ) : null}
          {technicians.map((row, index) => (
            <DayRowView
              key={row.row.id}
              row={row}
              bounds={bounds}
              className={index >= activeLimit ? EXTRA_ROW_CLASS : undefined}
            />
          ))}
          {inactive.map((row, index) => (
            <DayRowView
              key={row.row.id}
              row={row}
              bounds={bounds}
              className={index >= COLLAPSED_ROWS ? EXTRA_ROW_CLASS : undefined}
            />
          ))}
          {unassigned.map((row) => (
            <DayRowView key={row.row.id ?? "unassigned"} row={row} bounds={bounds} />
          ))}
        </ul>
      </div>
      </ExpandableRows>
    </BentoCard>
  );
}

/* Alto de cada carril de órdenes (barras de una línea). */
const LANE_REM = 1.375;

/* Tarjeta del técnico (nombre, contacto, estado) encima y, debajo, la línea de tiempo a todo el ancho. */
function DayRowView({ row, bounds, className }: { row: DayRow; bounds: Interval; className?: string }) {
  const name = row.row.id === null ? "Sin asignar" : row.row.name;
  const state = row.row.state ? `, ${TECHNICIAN_STATE[row.row.state].label.toLowerCase()}` : "";
  const shift = row.row.state ? (row.shift ? `, turno de ${SHIFT_LABEL[row.shift].toLowerCase()}` : ", sin turno") : "";
  const summary = `${name}${row.row.inactive ? " (inactivo)" : ""}: ${countLabel(row.orders.length)}${
    row.slots.length > 0 ? `, ${row.slots.length === 1 ? "1 hueco libre" : `${row.slots.length} huecos libres`}` : ""
  }${state}${shift}`;

  return (
    <li aria-label={summary} className={cn("flex flex-col gap-0.5", className)}>
      {/* Cabecera: tarjeta fija a la izquierda y, a su lado, las órdenes fuera del eje (sin añadir altura). */}
      <div className="flex min-w-0 items-center gap-2">
        <TechnicianCard row={row.row} count={countLabel(row.orders.length)} className={cn(STICKY, "shrink-0")} />
        <OutsideOrders orders={row.orders} bounds={bounds} />
      </div>
      <PlanTimeline orders={row.orders} slots={row.slots} bounds={bounds} laneRem={LANE_REM} showOutside={false} />
    </li>
  );
}
