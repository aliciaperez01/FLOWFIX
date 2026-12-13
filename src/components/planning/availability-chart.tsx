import { BentoCard } from "@/components/flow/bento";
import {
  formatMinutes,
  type DayAvailability,
  type WeekAvailability,
} from "@/lib/planning/charts";
import { WORKDAY } from "@/lib/planning/slots";
import { formatDayLong, formatDayShort } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";

const pad = (value: number) => String(value).padStart(2, "0");
const JORNADA = `${pad(WORKDAY.startHour)}:00–${WORKDAY.endHour}:00`;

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
 * Disponibilidad, vista Día (#42, §6.4): franja de la jornada por técnico
 * activo con lo ocupado y lo libre, y las horas libres. Franjas decorativas
 * (aria-hidden); tabla para lectores de pantalla.
 */
export function DayAvailabilityCard({ data }: { data: DayAvailability }) {
  const titleId = "planning-availability-title";
  const free = data.rows.reduce((acc, row) => acc + row.freeMinutes, 0);
  const summary = !data.workday
    ? "Fin de semana: fuera de la jornada de referencia."
    : `${formatMinutes(free)} libres en total, jornada ${JORNADA}.`;

  return (
    <BentoCard aria-labelledby={titleId} className="gap-2.5 px-4 py-3.5">
      <Header titleId={titleId} summary={summary} />
      {!data.workday ? null : data.rows.length === 0 ? (
        <Empty>No hay técnicos activos.</Empty>
      ) : (
        <figure className="flex flex-col gap-2">
          <Legend />
          <ul aria-hidden="true" className="flex flex-col gap-1.5">
            {data.rows.map((row) => (
              <li key={row.id} className="flex flex-col gap-0.5" title={`${row.name}: ${formatMinutes(row.freeMinutes)} libres`}>
                <span className="flex items-baseline justify-between gap-2 text-[0.6875rem] leading-3.5">
                  <span className="min-w-0 truncate font-medium text-text-strong">{row.name}</span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">{formatMinutes(row.freeMinutes)} libres</span>
                </span>
                <span className="relative block h-2 overflow-hidden rounded-full bg-line/60">
                  {row.busy.map((segment) => (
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

          <figcaption className="sr-only">{`Ocupación de la jornada ${JORNADA} por técnico, ${formatDayLong(data.date)}.`}</figcaption>
          <div className="sr-only">
            <table>
              <caption>Horas ocupadas y libres por técnico</caption>
              <thead>
                <tr>
                  <th scope="col">Técnico</th>
                  <th scope="col">Ocupado</th>
                  <th scope="col">Libre</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{row.name}</th>
                    <td>{formatMinutes(row.busyMinutes)}</td>
                    <td>{formatMinutes(row.freeMinutes)}</td>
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
 * Disponibilidad, vistas Semana y Técnico (#42, §6.4): rejilla técnico activo ×
 * día lun–vie con el % ocupado de la jornada (más intenso cuanto más carga).
 * Rejilla decorativa (aria-hidden); tabla para lectores de pantalla.
 */
export function WeekAvailabilityCard({ data }: { data: WeekAvailability }) {
  const titleId = "planning-availability-title";
  const cells = data.rows.flatMap((row) => row.cells);
  const average = cells.length
    ? Math.round(cells.reduce((acc, cell) => acc + cell.percent, 0) / cells.length)
    : 0;
  const columns = { gridTemplateColumns: `minmax(0, 1fr) repeat(${data.days.length}, 1.75rem)` };

  return (
    <BentoCard aria-labelledby={titleId} className="gap-2.5 px-4 py-3.5">
      <Header titleId={titleId} summary={`${average} % ocupado de media, jornada ${JORNADA}.`} />
      {data.rows.length === 0 ? (
        <Empty>No hay técnicos activos.</Empty>
      ) : (
        <figure className="flex flex-col gap-1">
          <div aria-hidden="true" className="flex flex-col gap-0.5 text-[0.625rem] leading-3.5">
            <div className="grid gap-0.5" style={columns}>
              <span className="text-muted-foreground">% ocupado</span>
              {data.days.map((day) => (
                <span
                  key={day.date}
                  className={cn("text-center", day.isToday ? "font-bold text-struct" : "text-muted-foreground")}
                >
                  {formatDayShort(day.date).slice(0, 3)}
                </span>
              ))}
            </div>
            {data.rows.map((row) => (
              <div key={row.id} className="grid items-center gap-0.5" style={columns}>
                <span className="min-w-0 truncate pr-1 font-medium text-text-strong" title={row.name}>
                  {row.name}
                </span>
                {row.cells.map((cell) => (
                  <span
                    key={cell.date}
                    title={`${row.name}, ${formatDayLong(cell.date)}: ${cell.percent} % ocupado`}
                    style={cellStyle(cell.percent)}
                    className={cn(
                      "rounded-xs py-0.5 text-center text-text-strong tabular-nums",
                      cell.percent === 0 && "border border-line",
                    )}
                  >
                    {cell.percent}
                  </span>
                ))}
              </div>
            ))}
          </div>

          <figcaption className="sr-only">{`Porcentaje ocupado de la jornada ${JORNADA} por técnico y día.`}</figcaption>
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
                {data.rows.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{row.name}</th>
                    {row.cells.map((cell) => (
                      <td key={cell.date}>{`${cell.percent} %`}</td>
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
