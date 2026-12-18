"use client";

import { useState } from "react";

import { formatMoney } from "@/lib/billing/money";
import type { EarningsPeriod } from "@/lib/dashboard/queries";
import { cn } from "@/lib/utils";

/* Escala «redonda» de un eje: 4 tramos de 1, 2, 5, 10… (mínimo 0–4). */
function niceScale(max: number): { top: number; ticks: number[] } {
  const raw = Math.max(4, max) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((factor) => factor * magnitude).find((value) => value >= raw) ?? raw;
  return { top: step * 4, ticks: [0, 1, 2, 3, 4].map((index) => index * step) };
}

/* Eje de euros compacto: «1,5 mil €». */
const COMPACT_EUR = new Intl.NumberFormat("es-ES", { notation: "compact", maximumFractionDigits: 1 });
const euroTick = (euros: number) => `${COMPACT_EUR.format(euros)} €`;

const completedText = (count: number) => (count === 1 ? "1 completada" : `${count} completadas`);
const valueText = (period: EarningsPeriod) =>
  `${period.longLabel}: ${formatMoney(period.earningsCents)} de ganancias, ${completedText(period.completed)}`;

/*
 * Ganancias frente a completadas (F-PAN-1, #49), SVG propio sin dependencias:
 * línea de ganancias sin IVA (--struct, eje izquierdo en €) sobre columnas
 * suaves de órdenes completadas (lavanda, eje derecho). El trazo no se deforma
 * al escalar (non-scaling-stroke); puntos, ejes y etiqueta flotante son HTML.
 * Cada periodo es una franja enfocable que muestra sus dos valores; los datos
 * completos van en una tabla para lectores de pantalla.
 */
export function EarningsChart({ periods, title }: { periods: EarningsPeriod[]; title: string }) {
  const [active, setActive] = useState<number | null>(null);
  const money = niceScale(Math.max(...periods.map((period) => period.earningsCents / 100)));
  const count = niceScale(Math.max(...periods.map((period) => period.completed)));
  const n = periods.length;
  const band = 100 / n;
  const x = (index: number) => (index + 0.5) * band;
  const yMoney = (cents: number) => 100 - (cents / 100 / money.top) * 100;
  const yCount = (value: number) => 100 - (value / count.top) * 100;
  const points = periods.map((period, index) => `${x(index)},${yMoney(period.earningsCents)}`).join(" ");
  const current = active === null ? null : periods[active];

  return (
    <figure className="flex min-h-0 flex-1 flex-col gap-2">
      <figcaption className="sr-only">{title}</figcaption>
      {/* Crece con la tarjeta (#51); mínimo 9rem para que se lea en móvil. */}
      <div className="grid flex-1 grid-cols-[auto_minmax(0,1fr)_auto] grid-rows-[minmax(9rem,1fr)_auto] gap-x-1.5">
        <div aria-hidden="true" className="relative h-full min-w-8 text-right text-[0.625rem] text-muted-foreground tabular-nums">
          {money.ticks.map((tick) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${100 - (tick / money.top) * 100}%` }}>
              {euroTick(tick)}
            </span>
          ))}
        </div>

        <div className="relative h-full" onMouseLeave={() => setActive(null)}>
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
          >
            {money.ticks.map((tick, index) => (
              <line
                key={tick}
                x1="0"
                x2="100"
                y1={100 - index * 25}
                y2={100 - index * 25}
                vectorEffect="non-scaling-stroke"
                className={cn("stroke-line", index === 0 ? "stroke-line-strong" : "[stroke-dasharray:2_3]")}
                strokeWidth="1"
              />
            ))}
            {periods.map((period, index) => (
              <rect
                key={period.key}
                x={x(index) - band * 0.25}
                width={band * 0.5}
                y={yCount(period.completed)}
                height={100 - yCount(period.completed)}
                className={cn(
                  "transition-[fill-opacity] duration-150 ease-out",
                  active === index ? "fill-accent/75" : "fill-accent/50",
                )}
              />
            ))}
            <polyline
              points={points}
              fill="none"
              vectorEffect="non-scaling-stroke"
              strokeWidth="2"
              strokeLinejoin="round"
              className="stroke-struct"
            />
          </svg>

          {/* Puntos de la línea (HTML: siempre redondos) */}
          {periods.map((period, index) => (
            <span
              key={period.key}
              aria-hidden="true"
              className={cn(
                "absolute block -translate-1/2 rounded-full bg-struct transition-[width,height] duration-150 ease-out",
                active === index ? "size-3" : "size-2",
              )}
              style={{ left: `${x(index)}%`, top: `${yMoney(period.earningsCents)}%` }}
            />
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
              style={{ left: `clamp(4.5rem, ${x(active as number)}%, calc(100% - 4.5rem))` }}
            >
              <p className="font-semibold">{current.longLabel}</p>
              <p className="flex items-center gap-1.5 tabular-nums">
                <span className="block size-2 rounded-full bg-struct" />
                {formatMoney(current.earningsCents)} sin IVA
              </p>
              <p className="flex items-center gap-1.5 tabular-nums">
                <span className="block size-2 rounded-xs border border-accent bg-accent/50" />
                {completedText(current.completed)}
              </p>
            </div>
          ) : null}
        </div>

        {/* Eje derecho: n.º de completadas */}
        <div aria-hidden="true" className="relative h-full min-w-4 text-left text-[0.625rem] text-muted-foreground tabular-nums">
          {count.ticks.map((tick) => (
            <span key={tick} className="absolute left-0 -translate-y-1/2" style={{ top: `${yCount(tick)}%` }}>
              {tick}
            </span>
          ))}
        </div>

        <div aria-hidden="true" className="relative col-start-2 h-4 text-[0.625rem] text-muted-foreground">
          {periods.map((period, index) => (
            <span
              key={period.key}
              className={cn(
                "absolute -translate-x-1/2 whitespace-nowrap",
                period.isCurrent && "font-bold text-text-strong",
                /* Móvil con muchos periodos: una etiqueta de cada dos (siempre la última). */
                n > 6 && index % 2 !== (n - 1) % 2 && "max-[560px]:hidden",
                /* Contenido muy estrecho (texto ampliado): solo la primera y la última. */
                index > 0 && index < n - 1 && "@max-[13rem]:hidden",
              )}
              style={{ left: `${x(index)}%` }}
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
              <th scope="col">Ganancias sin IVA</th>
              <th scope="col">Completadas</th>
            </tr>
          </thead>
          <tbody>
            {periods.map((period) => (
              <tr key={period.key}>
                <th scope="row">{period.longLabel}</th>
                <td>{formatMoney(period.earningsCents)}</td>
                <td>{period.completed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
