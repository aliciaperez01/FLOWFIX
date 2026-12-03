import { BentoCard, BentoStat } from "@/components/flow/bento";
import type { CompletedWeek } from "@/lib/dashboard/queries";
import { formatDayLong, weekdayIndex } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";

const INITIALS = ["L", "M", "X", "J", "V", "S", "D"];

/*
 * Completadas de la semana actual (§6.4): barras por día según `completed_at`
 * (Europe/Madrid); el día actual en --struct, el resto en lavanda.
 */
export function CompletedWeekCard({ completed }: { completed: CompletedWeek }) {
  const labelId = "completed-week-label";
  const max = Math.max(1, ...completed.days.map((day) => day.count));
  const summary = completed.days
    .map((day) => `${formatDayLong(day.date)}: ${day.count}`)
    .join("; ");

  return (
    <BentoCard aria-labelledby={labelId}>
      <BentoStat label="Completadas · semana" labelId={labelId} value={completed.total} />
      <div
        role="img"
        aria-label={`Completadas por día: ${summary}`}
        className="grid h-16 grid-cols-7 items-end gap-1.5"
      >
        {completed.days.map((day) => (
          <span
            key={day.date}
            data-today={day.isToday || undefined}
            className={cn("block rounded-t-sm rounded-b-xs", day.isToday ? "bg-struct" : "bg-accent")}
            style={{ height: `${Math.max(3, (day.count / max) * 100)}%` }}
          />
        ))}
      </div>
      <div
        aria-hidden="true"
        className="grid grid-cols-7 gap-1.5 text-center font-mono text-[0.625rem] text-muted-foreground"
      >
        {completed.days.map((day) => (
          <span key={day.date} className={cn(day.isToday && "font-bold text-text-strong")}>
            {INITIALS[weekdayIndex(day.date)]}
          </span>
        ))}
      </div>
      {completed.total === 0 ? (
        <p className="text-sm text-muted-foreground">Aún no hay órdenes completadas esta semana.</p>
      ) : null}
    </BentoCard>
  );
}
