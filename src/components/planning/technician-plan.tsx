import { BentoCard } from "@/components/flow/bento";
import { filterRows } from "@/components/planning/day-plan";
import { PlanTimeline } from "@/components/planning/plan-items";
import { ExpandableRows } from "@/components/planning/planning-rows";
import { PlanningToolbar } from "@/components/planning/planning-toolbar";
import { EXTRA_ROW_CLASS, TECHNICIAN_STATE, TechnicianCard } from "@/components/planning/technician-card";
import { COLLAPSED_ROWS, type TechnicianCell, type TechnicianPlan, type TechnicianState } from "@/lib/planning/board";
import { axisBounds } from "@/lib/planning/slots";
import { SHIFT_LABEL } from "@/lib/shifts/shifts";
import { formatDayLong, formatDayShort, formatWeekRange, startOfWeekKey } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";

const countLabel = (n: number) => (n === 1 ? "1 orden" : `${n} órdenes`);
const STICKY = "sticky left-0 z-10 bg-surface";
/* Ancho mínimo de cada día (7 días, #65) y alto de cada carril de la línea de tiempo. */
const DAY_MIN_REM = 6;
const LANE_REM = 1;

/*
 * Vista Técnico (§6.4, F-PLAN-3): tabla con una fila por técnico + «Sin
 * asignar» y una columna por día (los 7, #65). Disposición compacta (#53): la
 * tarjeta del técnico (contacto y estado en el día de referencia, #65) va
 * encima de sus celdas; cada celda es la carga del día y una línea de tiempo
 * 7:00–22:00 con huecos ≥ 1 h dentro del turno. Filtro por estado y lista
 * plegada a 6 técnicos. Si no cabe, scroll horizontal propio.
 */
export function TechnicianPlanView({
  plan,
  prevHref,
  nextHref,
  currentHref,
  tools,
  state,
  filter,
}: {
  plan: TechnicianPlan;
  prevHref: string;
  nextHref: string;
  currentHref: string;
  tools: React.ReactNode;
  state: TechnicianState | null;
  filter: React.ReactNode;
}) {
  const titleId = "planning-technician-title";
  const regionId = "planning-technician-rows";
  const { technicians, unassigned } = filterRows(plan.rows, state);
  const reference = plan.reference === plan.today ? "hoy" : `el ${formatDayLong(plan.reference)}`;
  const isCurrent = startOfWeekKey(plan.today) === plan.monday;
  const total = plan.days.reduce((sum, day) => sum + day.count, 0);
  const max = Math.max(
    1,
    ...plan.rows.flatMap((row) => row.cells.map((cell) => cell.orders.length)),
  );
  const columns = { gridTemplateColumns: `repeat(${plan.days.length}, minmax(0, 1fr))` };

  return (
    <BentoCard span={4} featured aria-labelledby={titleId}>
      <PlanningToolbar
        titleId={titleId}
        title={formatWeekRange(plan.monday)}
        unit="Semana"
        prevHref={prevHref}
        nextHref={nextHref}
        reset={isCurrent ? null : { href: currentHref, label: "Esta semana" }}
        tools={tools}
      />

      <ExpandableRows
        total={technicians.length}
        controls={regionId}
        toolbar={
          <>
            {filter}
            <p className="text-xs text-muted-foreground">
              {total === 0 ? "No hay órdenes programadas esta semana. " : ""}
              Estado de cada técnico {reference}.
            </p>
          </>
        }
      >
      <div
        id={regionId}
        role="region"
        aria-label={`Planificación por técnico de la ${formatWeekRange(plan.monday).toLowerCase()}`}
        tabIndex={0}
        className="relative -mx-1 overflow-x-auto rounded-md p-1"
      >
        {/* Tabla con roles ARIA y CSS grid: la cabecera de fila ocupa toda la anchura encima de sus celdas. */}
        <div
          role="table"
          aria-label={`Órdenes y huecos libres por técnico y día, ${formatWeekRange(plan.monday).toLowerCase()}`}
          className="flex flex-col gap-1"
          style={{ minWidth: `${plan.days.length * DAY_MIN_REM}rem` }}
        >
          <div role="rowgroup">
            <div role="row" className="grid gap-1.5" style={columns}>
              <span role="columnheader" className="sr-only">
                Técnico
              </span>
              {plan.days.map((day) => (
                <div
                  key={day.date}
                  role="columnheader"
                  data-today={day.isToday || undefined}
                  className={cn(
                    "rounded-sm px-2 py-0.5",
                    day.isToday && "outline-2 -outline-offset-2 outline-accent",
                  )}
                >
                  <span className="sr-only">{formatDayLong(day.date)}{day.isToday ? " (hoy)" : ""}</span>
                  <span aria-hidden="true" className="flex flex-col">
                    <span className="flex items-baseline gap-1.5 text-xs font-bold whitespace-nowrap text-text-strong">
                      {formatDayShort(day.date)}
                      {day.isToday ? (
                        <span className="text-[0.625rem] tracking-widest text-struct uppercase">Hoy</span>
                      ) : null}
                    </span>
                    <span className="text-[0.6875rem] font-normal text-muted-foreground tabular-nums">
                      {countLabel(day.count)}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div role="rowgroup" className="flex flex-col gap-0.5">
            {technicians.length === 0 ? (
              <div role="row">
                <span role="cell" className="block py-2 text-sm text-muted-foreground">
                  {state ? `Ningún técnico en estado «${TECHNICIAN_STATE[state].label}» ${reference}.` : "No hay técnicos activos."}
                </span>
              </div>
            ) : null}
            {[...technicians, ...unassigned].map(({ row, cells }, index) => (
              <div
                key={row.id ?? "unassigned"}
                role="row"
                className={cn(
                  "grid gap-x-1.5 gap-y-0.5",
                  row.state !== null && index >= COLLAPSED_ROWS && EXTRA_ROW_CLASS,
                )}
                style={columns}
              >
                <div role="rowheader" className={cn(STICKY, "col-span-full")}>
                  <TechnicianCard
                    row={row}
                    count={countLabel(cells.reduce((sum, cell) => sum + cell.orders.length, 0))}
                  />
                </div>
                {cells.map((cell) => (
                  <CellView key={cell.date} cell={cell} max={max} showShift={row.state !== null} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      </ExpandableRows>
    </BentoCard>
  );
}

/* Celda: carga del día (n.º + barra) y el eje 7–22 en una línea de tiempo compacta; turno o descanso. */
function CellView({ cell, max, showShift }: { cell: TechnicianCell; max: number; showShift: boolean }) {
  const shiftText = showShift ? (cell.shift ? `Turno de ${SHIFT_LABEL[cell.shift].toLowerCase()}` : "Descanso") : null;
  return (
    <div role="cell" className="flex min-w-0 flex-col gap-0.5" title={shiftText ?? undefined}>
      <span className="flex items-center gap-1.5 px-0.5 text-[0.625rem] leading-3.5 text-muted-foreground tabular-nums">
        {shiftText ? <span className="sr-only">{shiftText}. </span> : null}
        {showShift && !cell.shift && cell.orders.length === 0 ? "Descanso" : countLabel(cell.orders.length)}
        <span aria-hidden="true" className="h-1 flex-1 overflow-hidden rounded-full bg-line">
          <span
            className="block h-full bg-[linear-gradient(90deg,var(--struct),var(--accent))]"
            style={{ width: `${(cell.orders.length / max) * 100}%` }}
          />
        </span>
      </span>
      <PlanTimeline
        orders={cell.orders}
        slots={cell.slots}
        bounds={axisBounds(cell.date)}
        laneRem={LANE_REM}
        dense
        className="flex-1"
      />
    </div>
  );
}
