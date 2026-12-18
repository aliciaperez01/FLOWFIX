"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";

import { BentoCard, BentoStat } from "@/components/flow/bento";
import { PRIORITY_LABEL, PRIORITY_VAR } from "@/components/flow/priority";
import { TruncatedText } from "@/components/flow/truncated-text";
import { timeRange } from "@/components/planning/plan-items";
import type { DashboardOrder, InProgressList } from "@/lib/dashboard/queries";
import { cn } from "@/lib/utils";
import { useCalendarDialog } from "./calendar-context";
import { CalendarDialogProvider } from "./calendar-dialog";

/* Tarjetas visibles antes de «Ver N más». */
const VISIBLE = 6;

/*
 * En curso ahora (§6.4, #41): órdenes con estado «En curso», con tarea,
 * cliente, técnico y horario, en tarjetas pequeñas. Se ven 6; «Ver N más»
 * despliega el resto en la misma rejilla (y «Ver menos» lo pliega). Cada
 * tarjeta abre el detalle en el modal del calendario.
 */
export function InProgressCard({ inProgress }: { inProgress: InProgressList }) {
  const labelId = "in-progress-label";
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const visible = inProgress.orders.slice(0, VISIBLE);
  const rest = inProgress.orders.slice(VISIBLE);

  return (
    <BentoCard aria-labelledby={labelId}>
      <CalendarDialogProvider days={[]}>
        <BentoStat label="En curso ahora" labelId={labelId} value={inProgress.total} />
        {inProgress.orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ninguna orden en curso ahora.</p>
        ) : (
          /* Columnas según el ancho de la tarjeta en rem (@container). */
          <div className="@container">
          <ul
            id={listId}
            aria-label="Órdenes en curso"
            className="grid grid-cols-1 gap-2.5 @min-[17.5rem]:grid-cols-2 @min-[33rem]:grid-cols-3"
          >
            {visible.map((order) => (
              <li key={order.id}>
                <InProgressTile order={order} />
              </li>
            ))}
            {expanded
              ? rest.map((order) => (
                  <li key={order.id} className="animate-in fade-in-0 slide-in-from-top-1 duration-200 ease-out">
                    <InProgressTile order={order} />
                  </li>
                ))
              : null}
          </ul>
          </div>
        )}
        {rest.length > 0 ? (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => setExpanded((open) => !open)}
            className="inline-flex min-h-9 items-center gap-1.5 self-start rounded-sm px-1 text-xs font-semibold text-struct hover:underline"
          >
            {expanded ? "Ver menos" : `Ver ${rest.length} más`}
            <ChevronDown
              aria-hidden="true"
              className={cn("size-4 transition-transform duration-200 ease-out", expanded && "rotate-180")}
            />
          </button>
        ) : null}
      </CalendarDialogProvider>
    </BentoCard>
  );
}

/* Tarjeta pequeña: el botón entero abre el detalle; dentro no hay enlaces. */
function InProgressTile({ order }: { order: DashboardOrder }) {
  const { openOrder } = useCalendarDialog();

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(event) => openOrder(order.id, event.currentTarget)}
      data-order-id={order.id}
      data-priority={order.priority}
      className={cn(
        "flex h-full w-full min-w-0 flex-col gap-0.5 rounded-md border-l-4 border-(--p) bg-panel py-2.5 pr-3 pl-3 text-left text-xs neo-soft transition-[background-color,transform] duration-150 ease-out hover:bg-hover-row active:scale-[0.98]",
        PRIORITY_VAR[order.priority],
        order.priority === "urgent" && "outline-2 -outline-offset-2 outline-p-urgent",
      )}
    >
      <span className="font-medium whitespace-nowrap text-muted-foreground tabular-nums">
        {order.scheduled_start ? timeRange(order.scheduled_start, order.scheduled_end) : "—"}
      </span>
      <TruncatedText multiline text={order.title} className="line-clamp-2 font-semibold break-words text-text-strong" />
      <TruncatedText text={order.client_name} className="text-text" side="bottom" />
      <span className="mt-auto flex min-w-0 pt-1 text-muted-foreground">
        <span className="sr-only">Técnico: </span>
        <TruncatedText text={order.technician_name ?? "Sin técnico"} side="bottom" focusSide="right" />
      </span>
      <span className="sr-only">{`. Prioridad ${PRIORITY_LABEL[order.priority].toLowerCase()}. ${order.code}`}</span>
    </button>
  );
}
