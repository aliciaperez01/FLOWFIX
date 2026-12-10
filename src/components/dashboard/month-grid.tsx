"use client";

import { PRIORITY_LABEL, PRIORITY_VAR } from "@/components/flow/priority";
import { STATUS_LABEL } from "@/components/flow/status-badge";
import { formatTime, weekdayIndex } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";
import { useCalendarDialog } from "./calendar-context";
import { dayLabel, type BoardDay } from "./day-labels";
import type { BoardOrder } from "./order-card";

/* Órdenes visibles por día antes de «+N más» (escritorio y tablet). */
const MONTH_VISIBLE = 3;
const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie"];
const START_COL = [
  "col-start-1",
  "col-start-2",
  "col-start-3",
  "col-start-4",
  "col-start-5",
];

/*
 * Rejilla del mes (#41): lunes → viernes (el fin de semana va en el aviso de la cabecera), una celda hundida por día. El número
 * del día abre la planificación del día en el modal; cada orden (lista reducida,
 * hasta 3) abre su detalle. ≤ 560px: solo el número y la carga del día.
 */
export function MonthGrid({ days: allDays, label }: { days: BoardDay[]; label: string }) {
  const days = allDays.filter((day) => weekdayIndex(day.date) < 5);
  return (
    <div role="region" aria-label={label} className="flex flex-col gap-1.5">
      <div aria-hidden="true" className="grid grid-cols-5 gap-1.5 text-center text-[0.6875rem] font-semibold text-muted-foreground min-[561px]:gap-2">
        {WEEKDAYS.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <ol className="grid grid-cols-5 gap-1.5 min-[561px]:gap-2">
        {days.map((day, index) => (
          <MonthDay
            key={day.date}
            day={day}
            className={index === 0 ? START_COL[weekdayIndex(day.date)] : undefined}
          />
        ))}
      </ol>
    </div>
  );
}

function MonthDay({ day, className }: { day: BoardDay; className?: string }) {
  const { openDay } = useCalendarDialog();
  const visible = day.items.slice(0, MONTH_VISIBLE);
  const rest = day.items.length - visible.length;
  const hasUrgent = day.items.some((order) => order.priority === "urgent");

  return (
    <li
      aria-label={dayLabel(day)}
      data-today={day.isToday || undefined}
      className={cn(
        "flex min-w-0 flex-col gap-1 rounded-md p-1 neo-inset min-[561px]:min-h-28 min-[561px]:p-1.5",
        day.isToday && "outline-2 -outline-offset-2 outline-accent",
        className,
      )}
    >
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={(event) => openDay([day.date], event.currentTarget)}
        className="flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-sm px-1 text-xs transition-[background-color,transform] duration-150 ease-out hover:bg-hover-row active:scale-[0.97] min-[561px]:min-h-7 min-[561px]:flex-row min-[561px]:justify-between"
      >
        <span className={cn("font-bold tabular-nums", day.isToday ? "text-struct" : "text-text-strong")}>
          {Number(day.date.slice(8))}
          <span className="sr-only">. Ver planificación del día: {dayLabel(day)}</span>
        </span>
        {day.items.length > 0 ? (
          <span
            aria-hidden="true"
            className={cn(
              "rounded-full px-1.5 text-[0.625rem] font-semibold tabular-nums",
              hasUrgent ? "bg-[color-mix(in_srgb,var(--p-urgent)_18%,var(--panel))] text-text-strong" : "bg-line text-text-strong",
            )}
          >
            {day.items.length}
          </span>
        ) : null}
      </button>
      {visible.length > 0 ? (
        <ul className="flex flex-col gap-1 max-[560px]:hidden">
          {visible.map((order) => (
            <li key={order.id}>
              <MonthOrder order={order} />
            </li>
          ))}
        </ul>
      ) : null}
      {rest > 0 ? (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={(event) => openDay([day.date], event.currentTarget)}
          className="self-start rounded-sm px-1 py-0.5 text-[0.6875rem] font-semibold text-struct hover:underline max-[560px]:hidden"
        >
          +{rest} más<span className="sr-only"> el {dayLabel(day)}</span>
        </button>
      ) : null}
    </li>
  );
}

/* Elemento reducido: punto de prioridad, hora y título. */
function MonthOrder({ order }: { order: BoardOrder }) {
  const { openOrder } = useCalendarDialog();
  const urgent = order.priority === "urgent";

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(event) => openOrder(order.id, event.currentTarget)}
      data-order-id={order.id}
      data-priority={order.priority}
      data-urgent={urgent || undefined}
      className={cn(
        "flex w-full min-w-0 items-center gap-1.5 rounded-sm bg-panel px-1.5 py-1 text-left text-[0.6875rem] transition-[background-color,transform] duration-150 ease-out hover:bg-hover-row active:scale-[0.98]",
        PRIORITY_VAR[order.priority],
        urgent && "outline-1 -outline-offset-1 outline-p-urgent",
      )}
    >
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-(--p)" />
      {order.scheduled_start ? (
        <span className="shrink-0 font-mono text-muted-foreground tabular-nums">{formatTime(order.scheduled_start)}</span>
      ) : null}
      <span className="min-w-0 truncate text-text-strong">{order.title}</span>
      <span className="sr-only">
        {`, ${order.client_name}. Prioridad ${PRIORITY_LABEL[order.priority].toLowerCase()}. ${STATUS_LABEL[order.status]}. ${order.code}`}
      </span>
    </button>
  );
}
