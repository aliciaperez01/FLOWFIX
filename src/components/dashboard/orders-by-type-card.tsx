import type { CSSProperties } from "react";

import { BentoCard } from "@/components/flow/bento";
import type { OrdersByType, TypeSlice } from "@/lib/dashboard/queries";
import { WORK_ORDER_TYPE_LABEL, type WorkOrderType } from "@/types/work-order";

/* Color de cada tipo: tokens --type-* de globals.css (claro y oscuro). */
const typeColor = (type: WorkOrderType) => `var(--type-${type})`;

/* Geometría del donut (viewBox 140×140). */
const CENTER = 70;
const RADIUS = 42;
const STROKE = 18;
const LABEL_RADIUS = 63;
/* Hueco entre sectores, en unidades de pathLength (100 = vuelta completa). */
const GAP = 0.8;
/* Por debajo de este %, el sector no lleva etiqueta (está en la leyenda). */
const MIN_LABEL_PERCENT = 10;

type Sector = TypeSlice & { percent: number; start: number };

function sectorsOf(slices: TypeSlice[], total: number): Sector[] {
  let start = 0;
  return slices
    .filter((slice) => slice.count > 0)
    .sort((a, b) => b.count - a.count)
    .map((slice) => {
      const sector = { ...slice, percent: (slice.count / total) * 100, start };
      start += sector.percent;
      return sector;
    });
}

/* Punto de la etiqueta en mitad del sector (0 % arriba, sentido horario). */
function labelPoint(sector: Sector) {
  const angle = ((sector.start + sector.percent / 2) / 100) * 2 * Math.PI - Math.PI / 2;
  return { x: CENTER + LABEL_RADIUS * Math.cos(angle), y: CENTER + LABEL_RADIUS * Math.sin(angle) };
}

/* Periodo de `?chart` sin «por día»: un donut no se reparte por periodos. */
const PERIOD: Record<OrdersByType["range"], string> = {
  day: "esta semana",
  week: "últimas 8 semanas",
  month: "últimos 6 meses",
};

const formatPercent = (percent: number) => `${Math.round(percent)} %`;

/*
 * Órdenes por tipo (#53, §6.4): donut en SVG propio con las órdenes no
 * canceladas del periodo de `?chart`. El SVG es decorativo (aria-hidden); la
 * leyenda visible (nombre, n.º y %) es la versión textual, así que no depende
 * solo del color. Sin órdenes en el periodo: estado vacío.
 */
export function OrdersByTypeCard({ data }: { data: OrdersByType }) {
  const titleId = "orders-by-type-title";
  const sectors = data.total > 0 ? sectorsOf(data.slices, data.total) : [];
  const gap = sectors.length > 1 ? GAP : 0;

  return (
    <BentoCard aria-labelledby={titleId}>
      <div>
        <h2 id={titleId} className="text-xs font-medium text-muted-foreground">
          Órdenes por tipo
        </h2>
        <p className="text-xs text-text-strong">
          {PERIOD[data.range]}, sin canceladas
        </p>
      </div>

      {sectors.length === 0 ? (
        <p className="flex flex-1 items-center justify-center rounded-sm border border-dashed border-line-strong px-4 py-6 text-center text-sm text-muted-foreground">
          No hay órdenes programadas en este periodo.
        </p>
      ) : (
        <figure className="flex flex-1 flex-wrap items-center justify-center gap-x-6 gap-y-3">
          <figcaption className="sr-only">
            {`Órdenes por tipo, ${PERIOD[data.range]}: ${data.total} en total.`}
          </figcaption>
          <svg aria-hidden="true" viewBox="0 0 140 140" className="h-auto w-40 max-w-full shrink-0 overflow-visible">
            <circle cx={CENTER} cy={CENTER} r={RADIUS} fill="none" strokeWidth={STROKE} className="stroke-line" />
            {sectors.map((sector) => (
              <circle
                key={sector.type}
                cx={CENTER}
                cy={CENTER}
                r={RADIUS}
                fill="none"
                strokeWidth={STROKE}
                pathLength={100}
                strokeDasharray={`${Math.max(sector.percent - gap, 0.01)} ${100 - Math.max(sector.percent - gap, 0.01)}`}
                strokeDashoffset={-sector.start}
                transform={`rotate(-90 ${CENTER} ${CENTER})`}
                style={{ stroke: typeColor(sector.type) } satisfies CSSProperties}
              />
            ))}
            {sectors
              .filter((sector) => sector.percent >= MIN_LABEL_PERCENT)
              .map((sector) => {
                const { x, y } = labelPoint(sector);
                return (
                  <text
                    key={sector.type}
                    x={x}
                    y={y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="fill-text-strong text-[8px] font-semibold tabular-nums"
                  >
                    {formatPercent(sector.percent)}
                  </text>
                );
              })}
            <text
              x={CENTER}
              y={CENTER - 5}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-text-strong text-[18px] font-semibold tabular-nums"
            >
              {data.total}
            </text>
            <text
              x={CENTER}
              y={CENTER + 10}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-muted-foreground text-[8px]"
            >
              {data.total === 1 ? "orden" : "órdenes"}
            </text>
          </svg>

          <ul aria-label="Reparto por tipo" className="flex min-w-0 flex-col gap-1.5 text-xs">
            {sectors.map((sector) => (
              <li key={sector.type} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: typeColor(sector.type) } satisfies CSSProperties}
                  className="block size-2.5 shrink-0 rounded-full"
                />
                <span className="min-w-0 flex-1 text-text-strong">{WORK_ORDER_TYPE_LABEL[sector.type]}</span>
                <span className="text-text-strong tabular-nums">
                  {sector.count}
                  <span className="sr-only">{sector.count === 1 ? " orden," : " órdenes,"}</span>
                </span>
                <span className="w-10 text-right text-muted-foreground tabular-nums">
                  {formatPercent(sector.percent)}
                </span>
              </li>
            ))}
          </ul>
        </figure>
      )}
    </BentoCard>
  );
}
