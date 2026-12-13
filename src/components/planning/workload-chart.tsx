import { BentoCard } from "@/components/flow/bento";
import { STATUS_LABEL } from "@/components/flow/status-badge";
import { WORKLOAD_STATUSES, type WorkloadChart, type WorkloadStatus } from "@/lib/planning/charts";
import { formatDayLong, formatDayShort } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";

/* Mismos colores que los puntos de estado del calendario (§6.3). */
const STATUS_FILL: Record<WorkloadStatus, string> = {
  assigned: "bg-accent",
  in_progress: "bg-struct",
  completed: "bg-ok-fg",
};

/* Apilado de abajo arriba: completadas, en curso, asignadas. */
const STACK: readonly WorkloadStatus[] = ["completed", "in_progress", "assigned"];

const countLabel = (n: number) => (n === 1 ? "1 orden" : `${n} órdenes`);

const barLabel = (chart: WorkloadChart, label: string) =>
  /* Columnas estrechas: solo el nombre de pila (el completo, en `title` y en la tabla). */
  chart.by === "day" ? formatDayShort(label).slice(0, 3) : label.split(" ")[0];
const barName = (chart: WorkloadChart, label: string) =>
  chart.by === "day" ? formatDayLong(label) : label;

function summaryOf(chart: WorkloadChart, rangeLabel: string) {
  const parts = [`${countLabel(chart.total)} con técnico ${rangeLabel}`];
  if (chart.pending > 0) parts.push(`${chart.pending} sin asignar`);
  if (chart.weekend > 0) parts.push(`${chart.weekend} en fin de semana`);
  return `${parts.join(" · ")}.`;
}

/*
 * Carga de trabajo (#42, F-PLAN-2, §6.4): columnas apiladas por estado
 * (asignada / en curso / completada). Día: una por técnico; Semana y Técnico:
 * una por día (lun–dom, #65). Las pendientes no tienen técnico y se citan en el
 * resumen. Columnas decorativas (aria-hidden); tabla para lectores de pantalla.
 */
export function WorkloadChartCard({ chart, rangeLabel }: { chart: WorkloadChart; rangeLabel: string }) {
  const titleId = "planning-workload-title";
  const max = Math.max(1, ...chart.bars.map((bar) => bar.total));
  const summary = summaryOf(chart, rangeLabel);

  return (
    <BentoCard aria-labelledby={titleId} className="gap-2.5 px-4 py-3.5">
      <div>
        <h2 id={titleId} className="text-xs font-medium text-muted-foreground">
          Carga de trabajo
        </h2>
        <p className="text-xs text-text-strong">{summary}</p>
      </div>

      {chart.bars.length === 0 ? (
        <p className="rounded-sm px-3 py-4 text-center text-xs text-muted-foreground neo-inset">
          No hay técnicos activos.
        </p>
      ) : (
        <figure className="flex flex-col gap-2">
          <ul aria-hidden="true" className="flex flex-wrap gap-x-3 gap-y-0.5 text-[0.6875rem] text-muted-foreground">
            {WORKLOAD_STATUSES.map((status) => (
              <li key={status} className="inline-flex items-center gap-1">
                <span className={cn("block size-2 rounded-full", STATUS_FILL[status])} />
                {STATUS_LABEL[status]}
              </li>
            ))}
          </ul>

          <div
            aria-hidden="true"
            className="grid items-end gap-1.5"
            style={{ gridTemplateColumns: `repeat(${chart.bars.length}, minmax(0, 1fr))` }}
          >
            {chart.bars.map((bar) => (
              <div
                key={bar.key}
                title={`${barName(chart, bar.label)}: ${countLabel(bar.total)}`}
                className="flex min-w-0 flex-col items-center gap-0.5"
              >
                <span className="text-[0.625rem] leading-3 text-text-strong tabular-nums">{bar.total}</span>
                <span className="flex h-16 w-full max-w-7 flex-col justify-end overflow-hidden rounded-xs bg-line/50">
                  {STACK.map((status) =>
                    bar.counts[status] > 0 ? (
                      <span
                        key={status}
                        className={cn("block w-full border-t border-surface first:border-t-0", STATUS_FILL[status])}
                        style={{ height: `${(bar.counts[status] / max) * 100}%` }}
                      />
                    ) : null,
                  )}
                </span>
                <span
                  className={cn(
                    "w-full truncate text-center text-[0.625rem] leading-3",
                    bar.isToday ? "font-bold text-struct" : "text-muted-foreground",
                  )}
                >
                  {barLabel(chart, bar.label)}
                </span>
              </div>
            ))}
          </div>

          <figcaption className="sr-only">{`Carga de trabajo por ${chart.by === "day" ? "día" : "técnico"}, ${rangeLabel}.`}</figcaption>
          <div className="sr-only">
            <table>
              <caption>Órdenes por estado</caption>
              <thead>
                <tr>
                  <th scope="col">{chart.by === "day" ? "Día" : "Técnico"}</th>
                  {WORKLOAD_STATUSES.map((status) => (
                    <th key={status} scope="col">
                      {STATUS_LABEL[status]}
                    </th>
                  ))}
                  <th scope="col">Total</th>
                </tr>
              </thead>
              <tbody>
                {chart.bars.map((bar) => (
                  <tr key={bar.key}>
                    <th scope="row">
                      {barName(chart, bar.label)}
                      {bar.inactive ? " (inactivo)" : ""}
                      {bar.isToday ? " (hoy)" : ""}
                    </th>
                    {WORKLOAD_STATUSES.map((status) => (
                      <td key={status}>{bar.counts[status]}</td>
                    ))}
                    <td>{bar.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </figure>
      )}
    </BentoCard>
  );
}
