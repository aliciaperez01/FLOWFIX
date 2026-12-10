"use client";

import { PRIORITY_LABEL, PRIORITY_VAR } from "@/components/flow/priority";
import { StatusDot } from "@/components/flow/status-badge";
import { TruncatedText } from "@/components/flow/truncated-text";
import { timeRange } from "@/components/planning/plan-items";
import type { DashboardOrder } from "@/lib/dashboard/queries";
import { cn } from "@/lib/utils";
import { useCalendarDialog } from "./calendar-context";

/*
 * Orden de un día. Planificación (#32) añade `continued` en los días de
 * continuación de una orden de varios días («En proceso») y `dayStart`/`dayEnd`,
 * lo que ocupa ese día; el panel no los usa.
 */
export type BoardOrder = DashboardOrder & {
  continued?: boolean;
  dayStart?: string | null;
  dayEnd?: string | null;
};

/* Horario visible: el tramo del día si lo hay; si no, inicio–fin planificados. */
function boardTime(order: BoardOrder): string | null {
  if (order.dayStart) return timeRange(order.dayStart, order.dayEnd ?? null);
  if (order.continued) return null;
  return order.scheduled_start ? timeRange(order.scheduled_start, order.scheduled_end) : "—";
}

/*
 * Tarjeta compacta (#41), compartida por Semana (móvil y escritorio) y el modal
 * del día: horario y punto de estado en su línea (la hora nunca se recorta),
 * título en hasta 2 líneas y cliente en 1, con la franja de prioridad
 * (urgentes con borde rojo, §6.3). Es un botón que abre el detalle en un modal.
 */
export function OrderCard({ order }: { order: BoardOrder }) {
  const { openOrder } = useCalendarDialog();
  const urgent = order.priority === "urgent";
  const time = boardTime(order);

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(event) => openOrder(order.id, event.currentTarget)}
      data-order-id={order.id}
      data-priority={order.priority}
      data-urgent={urgent || undefined}
      data-continued={order.continued || undefined}
      className={cn(
        "grid w-full min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5 rounded-sm border-l-4 border-(--p) bg-panel py-2 pr-2 pl-2.5 text-left text-xs transition-[background-color,transform] duration-150 ease-out hover:bg-hover-row active:scale-[0.98]",
        PRIORITY_VAR[order.priority],
        urgent &&
          "bg-[color-mix(in_srgb,var(--p-urgent)_12%,var(--panel))] outline-2 -outline-offset-2 outline-p-urgent hover:bg-[color-mix(in_srgb,var(--p-urgent)_18%,var(--panel))]",
      )}
    >
      <span className="flex items-start justify-between gap-1.5 text-muted-foreground">
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[0.6875rem] font-medium tabular-nums">
          {order.continued ? (
            <span className="rounded-full bg-line px-1.5 text-[0.625rem] font-bold tracking-wide text-text-strong uppercase">
              En proceso
            </span>
          ) : null}
          {time ? <span className="whitespace-nowrap">{time}</span> : null}
        </span>
        <StatusDot status={order.status} className="mt-0.5" />
      </span>
      <TruncatedText
        multiline
        text={order.title}
        className="line-clamp-2 font-semibold break-words text-text-strong"
        side="right"
      />
      <TruncatedText text={order.client_name} className="text-text" side="bottom" />
      <span className="sr-only">
        {`. Prioridad ${PRIORITY_LABEL[order.priority].toLowerCase()}. ${order.code}`}
      </span>
    </button>
  );
}
