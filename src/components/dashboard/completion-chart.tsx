"use client";

import { useState } from "react";

import type { ChartPeriod } from "@/lib/dashboard/queries";
import { cn } from "@/lib/utils";

/* Escala «redonda» del eje Y: 4 tramos de 1, 2, 5, 10… */
function niceScale(max: number): { top: number; ticks: number[] } {
  const raw = Math.max(1, max) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 5, 10]
      .map((factor) => factor * magnitude)
      .find((value) => value >= raw) ?? raw;
  const top = step * 4;
  return { top, ticks: [0, 1, 2, 3, 4].map((index) => index * step) };
}

const valueText = (period: ChartPeriod) =>
  `${period.longLabel}: ${period.scheduled} programadas, ${period.completed} completadas`;

/*
 * Gráfico de líneas (#41), SVG propio: programadas (lavanda) y completadas
 * (--struct, con área suave), puntos por periodo, eje Y con escala y rejilla
 * tenue. El trazo se escala con el ancho (non-scaling-stroke); puntos, ejes y
 * etiqueta flotante son HTML para que no se deformen. Cada periodo es una
 * franja enfocable: al pasar el ratón o con el foco muestra las dos series.
 */
export function CompletionLineChart({
  periods,
  title,
}: {
  periods: ChartPeriod[];
  title: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const { top, ticks } = niceScale(
    Math.max(...periods.map((p) => Math.max(p.scheduled, p.completed))),
  );
  const n = periods.length;
  const x = (index: number) => (n === 1 ? 50 : 4 + (index / (n - 1)) * 92);
  const y = (value: number) => 100 - (value / top) * 100;
  const line = (key: "scheduled" | "completed") =>
    periods.map((period, index) => `${x(index)},${y(period[key])}`).join(" ");
  const area = `M ${x(0)},100 L ${line("completed").replaceAll(" ", " L ")} L ${x(n - 1)},100 Z`;
  const current = active === null ? null : periods[active];

  return (
    <figure className="flex min-h-0 flex-1 flex-col gap-2">
      <figcaption className="sr-only">{title}</figcaption>
      {/* Crece con la tarjeta (#51); mínimo 9rem para que se lea en móvil. */}
      <div className="grid flex-1 grid-cols-[auto_minmax(0,1fr)] grid-rows-[minmax(9rem,1fr)_auto] gap-x-1.5">
        {/* Eje Y */}
        <div
          aria-hidden="true"
          className="relative h-full w-6 text-right text-[0.625rem] text-muted-foreground tabular-nums"
        >
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-0 -translate-y-1/2"
              style={{ top: `${y(tick)}%` }}
            >
              {tick}
            </span>
          ))}
        </div>

        {/* Área de dibujo */}
        <div className="relative h-full" onMouseLeave={() => setActive(null)}>
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
          >
            {ticks.map((tick) => (
              <line
                key={tick}
                x1="0"
                x2="100"
                y1={y(tick)}
                y2={y(tick)}
                vectorEffect="non-scaling-stroke"
                className={cn(
                  "stroke-line",
                  tick === 0 ? "stroke-line-strong" : "[stroke-dasharray:2_3]",
                )}
                strokeWidth="1"
              />
            ))}
            {current ? (
              <line
                x1={x(active as number)}
                x2={x(active as number)}
                y1="0"
                y2="100"
                vectorEffect="non-scaling-stroke"
                className="stroke-line-strong"
                strokeWidth="1"
              />
            ) : null}
            <path d={area} className="fill-struct/12" />
            <polyline
              points={line("scheduled")}
              fill="none"
              vectorEffect="non-scaling-stroke"
              strokeWidth="2"
              strokeLinejoin="round"
              className="stroke-accent"
            />
            <polyline
              points={line("completed")}
              fill="none"
              vectorEffect="non-scaling-stroke"
              strokeWidth="2"
              strokeLinejoin="round"
              className="stroke-struct"
            />
          </svg>

          {/* Puntos (HTML: siempre redondos) */}
          {periods.map((period, index) => (
            <div key={period.key} aria-hidden="true">
              <span
                className={cn(
                  "absolute block -translate-1/2 rounded-full border-2 border-accent bg-surface transition-[width,height] duration-150 ease-out",
                  active === index ? "size-3" : "size-2",
                )}
                style={{ left: `${x(index)}%`, top: `${y(period.scheduled)}%` }}
              />
              <span
                className={cn(
                  "absolute block -translate-1/2 rounded-full bg-struct transition-[width,height] duration-150 ease-out",
                  active === index ? "size-3" : "size-2",
                )}
                style={{ left: `${x(index)}%`, top: `${y(period.completed)}%` }}
              />
            </div>
          ))}

          {/* Franjas enfocables por periodo */}
          <div className="absolute inset-0 flex">
            {periods.map((period, index) => (
              <span
                key={period.key}
                role="img"
                tabIndex={0}
                aria-label={valueText(period)}
                onMouseEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onBlur={() => setActive(null)}
                className="h-full flex-1 rounded-xs focus-visible:outline-2 focus-visible:outline-struct"
              />
            ))}
          </div>

          {/* Valores del periodo activo */}
          {current ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-sm glass px-2.5 py-1.5 text-xs whitespace-nowrap text-text-strong"
              style={{
                left: `clamp(4.5rem, ${x(active as number)}%, calc(100% - 4.5rem))`,
              }}
            >
              <p className="font-semibold">{current.longLabel}</p>
              <p className="flex items-center gap-1.5 tabular-nums">
                <span className="block size-2 rounded-full border-2 border-accent" />
                {current.scheduled} programadas
              </p>
              <p className="flex items-center gap-1.5 tabular-nums">
                <span className="block size-2 rounded-full bg-struct" />
                {current.completed} completadas
              </p>
            </div>
          ) : null}
        </div>

        {/* Eje X */}
        <div
          aria-hidden="true"
          className="relative col-start-2 h-4 text-[0.625rem] text-muted-foreground"
        >
          {periods.map((period, index) => (
            <span
              key={period.key}
              className={cn(
                "absolute whitespace-nowrap",
                /* Extremos alineados hacia dentro para no salirse del área. */
                n > 1 && index === 0 ? "" : n > 1 && index === n - 1 ? "-translate-x-full" : "-translate-x-1/2",
                period.isCurrent && "font-bold text-text-strong",
                /* Móvil con muchos periodos: una etiqueta de cada dos (siempre la última). */
                n > 6 && index % 2 !== (n - 1) % 2 && "max-[560px]:hidden",
              )}
              style={{ left: n > 1 && index === 0 ? 0 : n > 1 && index === n - 1 ? "100%" : `${x(index)}%` }}
            >
              {period.label}
            </span>
          ))}
        </div>
      </div>

      {/* Datos en tabla para lectores de pantalla */}
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">Periodo</th>
              <th scope="col">Programadas</th>
              <th scope="col">Completadas</th>
            </tr>
          </thead>
          <tbody>
            {periods.map((period) => (
              <tr key={period.key}>
                <th scope="row">{period.longLabel}</th>
                <td>{period.scheduled}</td>
                <td>{period.completed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
