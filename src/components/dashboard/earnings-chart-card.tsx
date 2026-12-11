import type { ReactNode } from "react";

import { BentoCard } from "@/components/flow/bento";
import type { EarningsChart as EarningsChartData } from "@/lib/dashboard/queries";
import { EarningsChart } from "./earnings-chart";

const RANGE_TITLE: Record<EarningsChartData["range"], string> = {
  day: "esta semana, por día",
  week: "últimas 8 semanas",
  month: "últimos 6 meses",
};

/*
 * Ganancias vs completadas (F-PAN-1, #49; sustituye a «Programadas y
 * completadas» de #41): selector Día / Semana / Mes (`tools`, por `?chart=`),
 * leyenda con texto y gráfico propio (sin dependencias). Ganancias = base sin
 * IVA de las órdenes completadas. Sin completadas en el rango: estado vacío.
 * El id del título se conserva para el bento.
 */
export function EarningsChartCard({ chart, tools }: { chart: EarningsChartData; tools: ReactNode }) {
  const titleId = "completion-chart-title";
  const empty = chart.periods.every((period) => period.completed === 0 && period.earningsCents === 0);

  return (
    <BentoCard aria-labelledby={titleId}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id={titleId} className="text-xs font-medium text-muted-foreground">
            Ganancias vs completadas
          </h2>
          <p className="text-xs text-text-strong">{RANGE_TITLE[chart.range]}</p>
        </div>
        {tools}
      </div>

      {empty ? (
        <p className="flex min-h-36 flex-1 items-center justify-center rounded-sm px-3 py-6 text-center text-sm text-muted-foreground neo-inset">
          Sin órdenes completadas en este periodo.
        </p>
      ) : (
        <>
          <ul aria-label="Leyenda del gráfico" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="relative block h-0.5 w-4 rounded-full bg-struct">
                <span className="absolute top-1/2 left-1/2 block size-2 -translate-1/2 rounded-full bg-struct" />
              </span>
              Ganancias sin IVA (€, eje izquierdo)
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="block h-3 w-2.5 rounded-xs border border-accent bg-accent/50" />
              Completadas (n.º, eje derecho)
            </li>
          </ul>

          <EarningsChart
            periods={chart.periods}
            title={`Ganancias sin IVA y órdenes completadas, ${RANGE_TITLE[chart.range]}`}
          />
        </>
      )}
    </BentoCard>
  );
}
