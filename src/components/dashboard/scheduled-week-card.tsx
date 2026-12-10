import { BentoCard, BentoStat } from "@/components/flow/bento";
import type { WeekBoardData } from "@/lib/dashboard/queries";
import { formatDayLong, formatDayShort, weekdayIndex } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";
import { PlanningLink } from "./planning-link";

/*
 * Programadas de la semana actual (#41): total de lunes a viernes (sin
 * canceladas, según `scheduled_start` en Europe/Madrid; los datos de
 * `getWeekBoard`) y mini gráfico por día con su número encima; hoy en --struct.
 * Contenido del panel ≥ 36rem (@container de la página): indicador compacto en fila. «Ver planificación →» (#51).
 */
export function ScheduledWeekCard({ week }: { week: WeekBoardData }) {
  const labelId = "scheduled-week-label";
  const days = week.days.filter((day) => weekdayIndex(day.date) < 5);
  const total = days.reduce((sum, day) => sum + day.items.length, 0);
  const max = Math.max(1, ...days.map((day) => day.items.length));
  const summary = days.map((day) => `${formatDayLong(day.date)}: ${day.items.length}`).join("; ");

  return (
    <BentoCard
      aria-labelledby={labelId}
      className="@min-[36rem]:flex-row @min-[36rem]:items-center @min-[36rem]:justify-between @min-[36rem]:gap-5"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <BentoStat label="Programadas · semana" labelId={labelId} value={total} />
        {total === 0 ? <p className="text-xs text-muted-foreground">Ninguna esta semana.</p> : null}
        <PlanningLink className="self-start -ml-1" />
      </div>
      <div
        role="img"
        aria-label={`Programadas por día: ${summary}`}
        className="grid grid-cols-5 items-end gap-2 @min-[36rem]:max-w-52 @min-[36rem]:min-w-0 @min-[36rem]:flex-1"
      >
        {days.map((day) => (
          <div key={day.date} data-today={day.isToday || undefined} className="flex min-w-0 flex-col items-center gap-1">
            <span
              className={cn(
                "text-[0.6875rem] tabular-nums",
                day.isToday ? "font-bold text-text-strong" : "text-muted-foreground",
              )}
            >
              {day.items.length}
            </span>
            <span className="flex h-12 w-full items-end @min-[36rem]:h-9">
              <span
                className={cn("block w-full rounded-t-sm rounded-b-xs", day.isToday ? "bg-struct" : "bg-accent")}
                style={{ height: `${Math.max(4, (day.items.length / max) * 100)}%` }}
              />
            </span>
            <span
              className={cn(
                "text-[0.625rem] whitespace-nowrap",
                day.isToday ? "font-bold text-text-strong" : "text-muted-foreground",
              )}
            >
              {formatDayShort(day.date).split(" ")[0]}
            </span>
          </div>
        ))}
      </div>
    </BentoCard>
  );
}
