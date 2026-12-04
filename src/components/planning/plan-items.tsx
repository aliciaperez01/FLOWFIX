import Link from "next/link";

import { PRIORITY_LABEL, PRIORITY_VAR } from "@/components/flow/priority";
import { STATUS_LABEL } from "@/components/flow/status-badge";
import type { PlanningEntry } from "@/lib/planning/board";
import type { Slot } from "@/lib/planning/slots";
import { formatTime } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";
import { TruncatedText } from "@/components/flow/truncated-text";

/* Piezas compartidas de las vistas Día y Técnico: tarjeta de orden y hueco libre. */

export const timeRange = (start: string, end: string | null) =>
  end ? `${formatTime(start)}–${formatTime(end)}` : formatTime(start);

/*
 * Hora visible: lo que ocupa la orden ese día dentro de la jornada (en las de
 * varios días, cada día su tramo); si queda fuera, su hora real.
 */
export function entryTime(order: PlanningEntry) {
  if (order.dayStart && order.dayEnd) return timeRange(order.dayStart, order.dayEnd);
  return order.scheduled_start ? timeRange(order.scheduled_start, order.scheduled_end) : "—";
}

/* Descripción completa para lectores de pantalla y `title`. */
export function orderDescription(order: PlanningEntry) {
  return `${order.continued ? "En proceso. " : ""}${entryTime(order)}, ${order.client_name}: ${order.title}. Prioridad ${PRIORITY_LABEL[order.priority].toLowerCase()}. ${STATUS_LABEL[order.status]}. ${order.code}`;
}

/* Etiqueta visible de los días de continuación de una orden de varios días. */
export function InProcessTag({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "shrink-0 rounded-full bg-line px-1.5 font-sans text-[0.625rem] font-bold tracking-wide text-text-strong uppercase",
        className,
      )}
    >
      En proceso
    </span>
  );
}

/* Tarjeta de orden con franja de prioridad (como la Semana); urgentes con borde rojo. */
export function PlanOrderCard({
  order,
  className,
  compact = false,
}: {
  order: PlanningEntry;
  className?: string;
  /* Bloques estrechos de la vista Día: sin título (va en la descripción). */
  compact?: boolean;
}) {
  const urgent = order.priority === "urgent";
  const description = orderDescription(order);

  return (
    <Link
      href={`/work-orders/${order.id}`}
      data-priority={order.priority}
      data-urgent={urgent || undefined}
      data-continued={order.continued || undefined}
      className={cn(
        "grid min-w-0 content-start gap-0.5 overflow-hidden rounded-sm border-l-4 border-(--p) bg-panel py-1.5 pr-2 pl-2.5 text-xs transition-colors hover:bg-hover-row",
        PRIORITY_VAR[order.priority],
        urgent &&
          "bg-[color-mix(in_srgb,var(--p-urgent)_12%,var(--panel))] outline-2 -outline-offset-2 outline-p-urgent hover:bg-[color-mix(in_srgb,var(--p-urgent)_18%,var(--panel))]",
        className,
      )}
    >
      <span aria-hidden="true" className="flex min-w-0 items-center gap-1.5">
        {order.continued ? <InProcessTag /> : null}
        <span className="truncate font-mono text-[0.6875rem] text-muted-foreground tabular-nums">
          {entryTime(order)}
        </span>
      </span>
      <TruncatedText aria-hidden text={order.client_name} className="font-semibold text-text-strong" />
      {compact ? null : (
        <TruncatedText aria-hidden text={order.title} className="text-text" side="bottom" />
      )}
      <span className="sr-only">{description}</span>
    </Link>
  );
}

/* Hueco libre (≥ 1 h) con borde discontinuo. */
export function FreeSlot({ slot, className }: { slot: Slot; className?: string }) {
  return (
    <span
      className={cn(
        "flex min-w-0 items-center gap-1 overflow-hidden rounded-sm border border-dashed border-line-strong px-2 py-1.5 text-[0.6875rem] whitespace-nowrap text-muted-foreground",
        className,
      )}
    >
      <span className="font-semibold">Libre</span>
      <span className="font-mono tabular-nums">{timeRange(slot.start, slot.end)}</span>
    </span>
  );
}
