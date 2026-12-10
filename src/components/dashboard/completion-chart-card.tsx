import type { ReactNode } from "react";

import { BentoCard } from "@/components/flow/bento";
import type { CompletionChart } from "@/lib/dashboard/queries";
import { CompletionLineChart } from "./completion-chart";

const RANGE_TITLE: Record<CompletionChart["range"], string> = {
  day: "esta semana, por día",
  week: "últimas 8 semanas",
  month: "últimos 6 meses",
};

/*
 * Programadas frente a completadas (#41): selector Día / Semana / Mes (`tools`,
 * por `?chart=`), leyenda y gráfico de líneas propio (sin dependencias).
 */
export function CompletionChartCard({ chart, tools }: { chart: CompletionChart; tools: ReactNode }) {
  const titleId = "completion-chart-title";

  return (
    <BentoCard aria-labelledby={titleId}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id={titleId} className="text-xs font-medium text-muted-foreground">
            Programadas y completadas
          </h2>
          <p className="text-xs text-text-strong">{RANGE_TITLE[chart.range]}</p>
        </div>
        {tools}
      </div>

      <ul aria-label="Leyenda del gráfico" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="relative block h-0.5 w-4 rounded-full bg-accent">
            <span className="absolute top-1/2 left-1/2 block size-2 -translate-1/2 rounded-full border-2 border-accent bg-surface" />
          </span>
          Programadas
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="relative block h-0.5 w-4 rounded-full bg-struct">
            <span className="absolute top-1/2 left-1/2 block size-2 -translate-1/2 rounded-full bg-struct" />
          </span>
          Completadas
        </li>
      </ul>

      <CompletionLineChart
        periods={chart.periods}
        title={`Programadas y completadas, ${RANGE_TITLE[chart.range]}`}
      />
    </BentoCard>
  );
}
