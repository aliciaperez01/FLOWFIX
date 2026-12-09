import { BentoCard } from "@/components/flow/bento";
import { FreeSlot, PlanOrderCard } from "@/components/planning/plan-items";
import { PlanningToolbar } from "@/components/planning/planning-toolbar";
import type { TechnicianCell, TechnicianPlan } from "@/lib/planning/board";
import { formatDayLong, formatDayShort, formatWeekRange, startOfWeekKey } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";
import { TruncatedText } from "@/components/flow/truncated-text";

const countLabel = (n: number) => (n === 1 ? "1 orden" : `${n} órdenes`);
const STICKY = "sticky left-0 z-10 bg-surface";

/*
 * Vista Técnico (§6.4): tabla con una fila por técnico activo + «Sin asignar»
 * y una columna por día (lun–vie; sáb/dom solo con órdenes). Cada celda: carga
 * del día, órdenes y huecos libres ≥ 1 h por orden horario. La primera columna
 * queda fija y la tabla hace scroll horizontal propio en pantallas estrechas.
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
        <table className="w-full min-w-max border-separate border-spacing-1.5 text-left">
          <caption className="sr-only">
            Órdenes y huecos libres por técnico y día, {formatWeekRange(plan.monday).toLowerCase()}
          </caption>
          <thead>
            <tr>
              <th scope="col" className={cn(STICKY, "w-20 min-[561px]:w-40")}>
                <span className="sr-only">Técnico</span>
              </th>
              {plan.days.map((day) => (
                <th
                  key={day.date}
                  scope="col"
                  data-today={day.isToday || undefined}
                  className={cn(
                    "min-w-36 rounded-md px-2.5 py-1.5 align-bottom min-[561px]:min-w-40",
                    day.isToday && "outline-2 -outline-offset-2 outline-accent",
                  )}
                >
                  <span className="sr-only">{formatDayLong(day.date)}{day.isToday ? " (hoy)" : ""}</span>
                  <span aria-hidden="true" className="flex flex-wrap items-baseline justify-between gap-x-2 max-[560px]:w-31">
                    <span className="text-[0.8125rem] font-bold text-text-strong">{formatDayShort(day.date)}</span>
                    <span className="text-[0.6875rem] font-normal text-muted-foreground tabular-nums">
                      {day.isToday ? (
                        <span className="mr-1.5 font-bold tracking-widest text-struct uppercase">Hoy</span>
                      ) : null}
                      {countLabel(day.count)}
                    </span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {plan.rows.map(({ row, cells }) => (
              <tr key={row.id ?? "unassigned"}>
                <th scope="row" className={cn(STICKY, "max-w-20 pr-2 align-top min-[561px]:max-w-40")}>
                  <TruncatedText
                    text={row.name}
                    className={cn("mt-1.5 text-[0.8125rem] font-bold", row.id === null ? "text-err-fg" : "text-text-strong")}
                  />
                  <span className="block text-[0.6875rem] font-normal text-muted-foreground tabular-nums">
                    {row.inactive ? "Inactivo · " : ""}
                    {countLabel(cells.reduce((sum, cell) => sum + cell.orders.length, 0))}
                  </span>
                </th>
                {cells.map((cell) => (
                  <CellView key={cell.date} cell={cell} max={max} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </BentoCard>
  );
}

function CellView({ cell, max }: { cell: TechnicianCell; max: number }) {
  const entries = [
    ...cell.orders.map((order) => ({
      key: order.id,
      /* Tramo del día (las de varios días, desde el inicio de jornada); fuera de jornada, su hora real. */
      start: order.dayStart
        ? new Date(order.dayStart).getTime()
        : order.continued
          ? -Infinity
          : new Date(order.scheduled_start as string).getTime(),
      node: <PlanOrderCard order={order} />,
    })),
    ...cell.slots.map((slot) => ({
      key: `slot-${slot.start}`,
      start: new Date(slot.start).getTime(),
      node: <FreeSlot slot={slot} />,
    })),
  ].sort((a, b) => a.start - b.start);

  return (
    <td className="min-w-36 rounded-md p-2 align-top neo-inset min-[561px]:min-w-40">
      {/* En móvil el día tiene ancho fijo (las tarjetas recortan con «…») para que quepa al menos uno entero junto a los técnicos. */}
      <div className="flex flex-col gap-1.5 max-[560px]:w-32">
        <span className="flex items-center gap-2 px-0.5 text-[0.6875rem] text-muted-foreground tabular-nums">
          {countLabel(cell.orders.length)}
          <span aria-hidden="true" className="h-1 flex-1 overflow-hidden rounded-full bg-line">
            <span
              className="block h-full bg-[linear-gradient(90deg,var(--struct),var(--accent))]"
              style={{ width: `${(cell.orders.length / max) * 100}%` }}
            />
          </span>
        </span>
        {entries.length > 0 ? (
          <ul className="flex flex-col gap-1.5">
            {entries.map((entry) => (
              <li key={entry.key}>{entry.node}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </td>
  );
}
