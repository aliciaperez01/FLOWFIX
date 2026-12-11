import { BentoCard } from "@/components/flow/bento";
import { PlanTimeline } from "@/components/planning/plan-items";
import { PlanningToolbar } from "@/components/planning/planning-toolbar";
import type { TechnicianCell, TechnicianPlan } from "@/lib/planning/board";
import { workdayBounds } from "@/lib/planning/slots";
import { formatDayLong, formatDayShort, formatWeekRange, startOfWeekKey } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";
import { TruncatedText } from "@/components/flow/truncated-text";

const countLabel = (n: number) => (n === 1 ? "1 orden" : `${n} órdenes`);
const STICKY = "sticky left-0 z-10 bg-surface";
/* Ancho mínimo de cada día y alto de cada carril de la línea de tiempo. */
const DAY_MIN_REM = 8.5;
const LANE_REM = 1.125;

/*
 * Vista Técnico (§6.4): tabla con una fila por técnico activo + «Sin asignar»
 * y una columna por día (lun–vie; sáb/dom solo con órdenes). Disposición
 * compacta (#53): el nombre va encima de sus celdas (sin columna de nombres) y
 * cada celda es la carga del día y una línea de tiempo 8:00–18:00 con barras
 * de una línea y huecos ≥ 1 h. Si no cabe, scroll horizontal propio.
 */
export function TechnicianPlanView({
  plan,
  prevHref,
  nextHref,
  currentHref,
  tools,
}: {
  plan: TechnicianPlan;
  prevHref: string;
  nextHref: string;
  currentHref: string;
  tools: React.ReactNode;
}) {
  const titleId = "planning-technician-title";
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

      {total === 0 ? (
        <p className="text-sm text-muted-foreground">No hay órdenes programadas esta semana.</p>
      ) : null}

      <div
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
                  <span aria-hidden="true" className="flex flex-wrap items-baseline justify-between gap-x-2">
                    <span className="text-xs font-bold text-text-strong">{formatDayShort(day.date)}</span>
                    <span className="text-[0.6875rem] font-normal text-muted-foreground tabular-nums">
                      {day.isToday ? (
                        <span className="mr-1.5 font-bold tracking-widest text-struct uppercase">Hoy</span>
                      ) : null}
                      {countLabel(day.count)}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div role="rowgroup" className="flex flex-col gap-0.5">
            {plan.rows.map(({ row, cells }) => (
              <div key={row.id ?? "unassigned"} role="row" className="grid gap-x-1.5 gap-y-0.5" style={columns}>
                <div role="rowheader" className={cn(STICKY, "col-span-full flex w-fit max-w-[min(100%,20rem)] items-baseline gap-2 pr-2 leading-4")}>
                  <TruncatedText
                    text={row.name}
                    className={cn("text-xs font-bold", row.id === null ? "text-err-fg" : "text-text-strong")}
                  />
                  <span className="shrink-0 text-[0.6875rem] font-normal text-muted-foreground tabular-nums">
                    {row.inactive ? "Inactivo · " : ""}
                    {countLabel(cells.reduce((sum, cell) => sum + cell.orders.length, 0))}
                  </span>
                </div>
                {cells.map((cell) => (
                  <CellView key={cell.date} cell={cell} max={max} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </BentoCard>
  );
}

/* Celda: carga del día (n.º + barra) y la jornada en una línea de tiempo compacta. */
function CellView({ cell, max }: { cell: TechnicianCell; max: number }) {
  return (
    <div role="cell" className="flex min-w-0 flex-col gap-0.5">
      <span className="flex items-center gap-1.5 px-0.5 text-[0.625rem] leading-3.5 text-muted-foreground tabular-nums">
        {countLabel(cell.orders.length)}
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
        bounds={workdayBounds(cell.date)}
        laneRem={LANE_REM}
        dense
        className="flex-1"
      />
    </div>
  );
}
