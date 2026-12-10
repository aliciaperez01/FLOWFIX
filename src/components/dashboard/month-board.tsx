import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { BentoCard } from "@/components/flow/bento";
import { PriorityScale } from "@/components/flow/priority";
import { StatusLegend } from "@/components/flow/status-badge";
import { Button } from "@/components/ui/button";
import type { MonthBoardData } from "@/lib/dashboard/queries";
import { addMonthsToKey, formatMonth, monthOfKey, weekdayIndex } from "@/lib/work-orders/dates";
import { CalendarDialogProvider } from "./calendar-dialog";
import { WeekendNotice } from "./day-parts";
import { MonthGrid } from "./month-grid";

/*
 * Mes del panel (#41), con la misma cabecera que la Semana: anterior/siguiente
 * por `?view=month&month=YYYY-MM`, volver al mes actual, leyenda y `tools`.
 */
export function MonthBoard({
  data,
  basePath = "/dashboard",
  tools,
}: {
  data: MonthBoardData;
  basePath?: string;
  tools?: React.ReactNode;
}) {
  const { month, today, days } = data;
  const href = (offset: number) => `${basePath}?view=month&month=${addMonthsToKey(month, offset)}`;
  const isCurrent = month === monthOfKey(today);
  const total = days.reduce((sum, day) => sum + day.items.length, 0);
  const titleId = "month-board-title";

  return (
    <BentoCard span={4} featured aria-labelledby={titleId}>
      <CalendarDialogProvider days={days}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2.5">
              <Button asChild variant="neo" size="icon-sm">
                <Link href={href(-1)} aria-label="Mes anterior">
                  <ChevronLeft aria-hidden="true" />
                </Link>
              </Button>
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">Planificación</p>
                <h2 id={titleId} className="text-base font-semibold whitespace-nowrap text-text-strong min-[561px]:text-lg">
                  {formatMonth(month)}
                </h2>
              </div>
              <Button asChild variant="neo" size="icon-sm">
                <Link href={href(1)} aria-label="Mes siguiente">
                  <ChevronRight aria-hidden="true" />
                </Link>
              </Button>
            </div>
            {isCurrent ? null : (
              <Button asChild variant="ghost" size="sm">
                <Link href={`${basePath}?view=month`}>Este mes</Link>
              </Button>
            )}
            <WeekendNotice days={days.filter((day) => weekdayIndex(day.date) >= 5)} />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <PriorityScale />
            <StatusLegend />
            {tools}
          </div>
        </div>

        {total === 0 ? (
          <p className="text-sm text-muted-foreground">No hay órdenes programadas este mes.</p>
        ) : null}

        <MonthGrid days={days} label={`Órdenes de ${formatMonth(month).toLowerCase()}`} />
      </CalendarDialogProvider>
    </BentoCard>
  );
}
