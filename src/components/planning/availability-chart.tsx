import { BentoCard } from "@/components/flow/bento";
import { EXTRA_ROW_CLASS } from "@/components/planning/technician-card";
import { COLLAPSED_ROWS, type TechnicianState } from "@/lib/planning/board";
import {
  formatMinutes,
  type DayAvailability,
  type WeekAvailability,
} from "@/lib/planning/charts";
import { SHIFT_LABEL } from "@/lib/shifts/shifts";
import { formatDayLong, formatDayShort } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";

/* Lista de la Disponibilidad: la pliega el mismo «Ver todos» que las filas (aria-controls). */
export const AVAILABILITY_LIST_ID = "planning-availability-list";

/* Nombre de pila para la rejilla estrecha de 7 días (el completo va en el title y en la tabla). */
const DAY_LETTER = ["L", "M", "X", "J", "V", "S", "D"];
const firstName = (name: string) => name.split(" ")[0] ?? name;

/*
 * Intensidad de la celda: mezcla de --struct sobre la superficie, como
 * máximo al 45 % para que el texto (--text-strong) siga en AA en ambos temas.
 */
const MAX_MIX = 45;
const cellStyle = (percent: number) =>
  percent === 0
    ? undefined
    : { backgroundColor: `color-mix(in oklab, var(--struct) ${Math.round(8 + (percent / 100) * (MAX_MIX - 8))}%, transparent)` };

function Header({ titleId, summary }: { titleId: string; summary: string }) {
  return (
    <div>
      <h2 id={titleId} className="text-xs font-medium text-muted-foreground">
        Disponibilidad
      </h2>
      <p className="text-xs text-text-strong">{summary}</p>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-sm px-3 py-4 text-center text-xs text-muted-foreground neo-inset">{children}</p>;
}

/*
 * Disponibilidad, vista Día (#42, §6.4, F-PLAN-3): franja del turno de cada
 * técnico con turno ese día, con lo ocupado y lo libre, y las horas libres;
 * los que descansan, con franja vacía y «Descanso». Mismo orden, filtro
 * `?status=` y plegado a 6 que las filas del calendario (#65). Franjas
 * decorativas (aria-hidden); tabla para lectores de pantalla.
 */
export function DayAvailabilityCard({
  data,
  state,
  limit = COLLAPSED_ROWS,
}: {
  data: DayAvailability;
  state: TechnicianState | null;
  /* Filas visibles plegado: las mismas que los técnicos activos del calendario (filterRows.activeLimit). */
  limit?: number;
}) {
  const titleId = "planning-availability-title";
  const byId = new Map(data.rows.map((row) => [row.id, row]));
  const names = new Map(data.rest.map((technician) => [technician.id, technician.name]));
  /* Mismo orden, filtro y plegado que las filas del calendario (#65). */
  const items = data.order
    .filter((item) => state === null || item.state === state)
    .map((item) => ({ ...item, row: byId.get(item.id) ?? null, name: byId.get(item.id)?.name ?? names.get(item.id) ?? "" }));
  const free = items.reduce((acc, item) => acc + (item.row?.freeMinutes ?? 0), 0);
  const summary =
    data.rows.length === 0 ? "Nadie tiene turno este día." : `${formatMinutes(free)} libres en total dentro de los turnos.`;

  return (
    <BentoCard aria-labelledby={titleId} className="gap-2.5 px-4 py-3.5">
      <Header titleId={titleId} summary={summary} />
      {items.length === 0 ? (
        <Empty>{data.order.length === 0 ? "No hay técnicos activos." : "Ningún técnico con este estado."}</Empty>
      ) : (
        <figure id={AVAILABILITY_LIST_ID} className="flex flex-col gap-2">
          <Legend />
          <ul aria-hidden="true" className="flex flex-col gap-1.5">
            {items.map((item, index) => (
              <li
                key={item.id}
                className={cn("flex flex-col gap-0.5", index >= limit && EXTRA_ROW_CLASS)}
                title={
                  item.row
                    ? `${item.name} (${SHIFT_LABEL[item.row.shift].toLowerCase()}): ${formatMinutes(item.row.freeMinutes)} libres`
                    : `${item.name}: descanso`
                }
              >
                <span className="flex items-baseline justify-between gap-2 text-[0.6875rem] leading-3.5">
                  <span className="min-w-0 truncate font-medium text-text-strong">{item.name}</span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {item.row ? `${formatMinutes(item.row.freeMinutes)} libres` : "Descanso"}
                  </span>
                </span>
                <span
                  className={cn(
                    "relative block h-2 overflow-hidden rounded-full",
                    item.row ? "bg-line/60" : "border border-dashed border-line-strong",
                  )}
                >
                  {item.row?.busy.map((segment) => (
                    <span
                      key={segment.from}
                      className="absolute inset-y-0 block bg-struct"
                      style={{ left: `${segment.from * 100}%`, width: `${(segment.to - segment.from) * 100}%` }}
                    />
                  ))}
                </span>
              </li>
            ))}
          </ul>

          <figcaption className="sr-only">{`Ocupación del turno de cada técnico, ${formatDayLong(data.date)}.`}</figcaption>
          <div className="sr-only">
            <table>
              <caption>Horas ocupadas y libres por técnico</caption>
              <thead>
                <tr>
                  <th scope="col">Técnico</th>
                  <th scope="col">Turno</th>
                  <th scope="col">Ocupado</th>
                  <th scope="col">Libre</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={item.id} className={index >= limit ? EXTRA_ROW_CLASS : undefined}>
                    <th scope="row">{item.name}</th>
                    <td>{item.row ? SHIFT_LABEL[item.row.shift] : "Descanso"}</td>
                    <td>{item.row ? formatMinutes(item.row.busyMinutes) : "—"}</td>
                    <td>{item.row ? formatMinutes(item.row.freeMinutes) : "—"}</td>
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

function Legend() {
  return (
    <ul aria-hidden="true" className="flex flex-wrap gap-x-3 gap-y-0.5 text-[0.6875rem] text-muted-foreground">
      <li className="inline-flex items-center gap-1">
        <span className="block h-2 w-3 rounded-full bg-struct" />
        Ocupado
      </li>
      <li className="inline-flex items-center gap-1">
        <span className="block h-2 w-3 rounded-full bg-line/60" />
        Libre
      </li>
    </ul>
  );
}

/*
 * Disponibilidad, vistas Semana y Técnico (#42, §6.4, F-PLAN-3): rejilla
 * técnico activo × día (lun–dom) con el % ocupado de su turno (más intenso
 * cuanto más carga); «–» si ese día descansa. Rejilla decorativa
 * (aria-hidden); tabla para lectores de pantalla.
 */
export function WeekAvailabilityCard({
  data,
  state = null,
  limit = null,
}: {
  data: WeekAvailability;
  /* Vista Técnico (#65): mismo filtro y plegado que sus filas (filterRows.activeLimit); en Semana, todos. */
  state?: TechnicianState | null;
  limit?: number | null;
}) {
  const titleId = "planning-availability-title";
  const rows = data.rows.filter((row) => state === null || row.state === state);
  const extra = (index: number) => (limit !== null && index >= limit ? EXTRA_ROW_CLASS : undefined);
  const percents = rows.flatMap((row) => row.cells).flatMap((cell) => (cell.percent === null ? [] : [cell.percent]));
  const average = percents.length ? Math.round(percents.reduce((acc, percent) => acc + percent, 0) / percents.length) : 0;
  const columns = { gridTemplateColumns: `minmax(0, 1fr) repeat(${data.days.length}, 1.25rem)` };

  return (
    <BentoCard aria-labelledby={titleId} className="gap-2.5 px-4 py-3.5">
      <Header titleId={titleId} summary={`${average} % ocupado de media en los turnos.`} />
      {rows.length === 0 ? (
        <Empty>{data.rows.length === 0 ? "No hay técnicos activos." : "Ningún técnico con este estado."}</Empty>
      ) : (
        <figure id={AVAILABILITY_LIST_ID} className="flex flex-col gap-1">
          <div aria-hidden="true" className="flex flex-col gap-0.5 text-[0.625rem] leading-3.5">
            <div className="grid gap-0.5" style={columns}>
              <span className="truncate text-muted-foreground">%</span>
              {data.days.map((day, index) => (
                <span
                  key={day.date}
                  className={cn("text-center", day.isToday ? "font-bold text-struct" : "text-muted-foreground")}
                >
                  {DAY_LETTER[index] ?? formatDayShort(day.date).slice(0, 1)}
                </span>
              ))}
            </div>
            {rows.map((row, index) => (
              <div key={row.id} className={cn("grid items-center gap-0.5", extra(index))} style={columns}>
                <span className="min-w-0 truncate pr-1 font-medium text-text-strong" title={row.name}>
                  {firstName(row.name)}
                </span>
                {row.cells.map((cell) => (
                  <span
                    key={cell.date}
                    title={`${row.name}, ${formatDayLong(cell.date)}: ${cell.percent === null ? "descanso" : `${cell.percent} % ocupado`}`}
                    style={cell.percent === null ? undefined : cellStyle(cell.percent)}
                    className={cn(
                      "rounded-xs py-px text-center text-[0.5625rem] leading-3.5 text-text-strong tabular-nums",
                      cell.percent === 0 && "border border-line",
                      cell.percent === null && "text-muted-foreground",
                    )}
                  >
                    {cell.percent === null ? "–" : cell.percent}
                  </span>
                ))}
              </div>
            ))}
          </div>

          <figcaption className="sr-only">Porcentaje ocupado del turno por técnico y día.</figcaption>
          <div className="sr-only">
            <table>
              <caption>Porcentaje ocupado por técnico y día</caption>
              <thead>
                <tr>
                  <th scope="col">Técnico</th>
                  {data.days.map((day) => (
                    <th key={day.date} scope="col">
                      {formatDayLong(day.date)}
                      {day.isToday ? " (hoy)" : ""}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.id} className={extra(index)}>
                    <th scope="row">{row.name}</th>
                    {row.cells.map((cell) => (
                      <td key={cell.date}>{cell.percent === null ? "Descanso" : `${cell.percent} %`}</td>
                    ))}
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
