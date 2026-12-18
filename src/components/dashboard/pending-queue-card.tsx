"use client";

import { useId, useState } from "react";

import { BentoCard, BentoStat } from "@/components/flow/bento";
import { CollapseToggle } from "@/components/flow/collapse-toggle";
import { PriorityChip } from "@/components/flow/priority";
import { WorkOrderAssignDialog } from "@/components/work-orders/work-order-assign-dialog";
import type { PendingQueue } from "@/lib/dashboard/queries";
import { COLLAPSED_ROWS } from "@/lib/planning/board";
import { useCalendarDialog } from "./calendar-context";
import { CalendarDialogProvider } from "./calendar-dialog";
import { formatDateTime } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";
import { TruncatedText } from "@/components/flow/truncated-text";

/*
 * Pendientes de asignar (§6.4): total y las siguientes (urgentes primero,
 * luego por fecha) con «Asignar» (diálogo existente; la acción revalida el panel).
 * Con más de 6, plegada a 6 con «Ver todos (n)» / «Ver menos» (§6.4, #64).
 * Al pasar el ratón o con el foco dentro (#41), la fila se eleva, su borde se
 * ilumina y aparece la descripción breve (sin movimiento con reduced-motion).
 * Toda la fila abre el detalle en el modal (botón con superposición, patrón
 * «stretched»); «Asignar» es un control hermano por encima y no abre el modal.
 */
export function PendingQueueCard({ pending }: { pending: PendingQueue }) {
  const labelId = "pending-queue-label";
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const collapsible = pending.next.length > COLLAPSED_ROWS;
  const visible = expanded || !collapsible ? pending.next : pending.next.slice(0, COLLAPSED_ROWS);

  return (
    <BentoCard aria-labelledby={labelId}>
      <CalendarDialogProvider days={[]}>
      <BentoStat label="Pendientes de asignar" labelId={labelId} value={pending.total} />
      {pending.next.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay órdenes pendientes de asignar.</p>
      ) : (
        <ul id={listId} className="@container flex flex-col gap-2" aria-label="Siguientes órdenes pendientes">
          {visible.map((order) => (
            <li
              key={order.id}
              className={cn(
                /* Según el ancho de la lista en rem (@container), para que valga también con el texto ampliado.
                   < 14rem: apilado en una columna.
                   < 26rem: título a todo el ancho; debajo chip · Asignar y, en su línea, la fecha (#51: sin montarse).
                   ≥ 26rem: chip | título y fecha | Asignar. */
                "group relative grid grid-cols-1 @min-[14rem]:grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1.5 rounded-sm py-2 pr-2 pl-3 neo-inset outline-2 -outline-offset-2 transition-[transform,box-shadow,outline-color] duration-200 ease-out hover:-translate-y-0.5 hover:neo-soft focus-within:-translate-y-0.5 focus-within:neo-soft",
                order.priority === "urgent"
                  ? "outline-p-urgent"
                  : "outline-transparent hover:outline-struct/60 focus-within:outline-struct/60",
                /* La fila oculta de la descripción ya suma el hueco de la rejilla. */
                order.description && "pb-0.5",
              )}
            >
              <RowButton id={order.id} text={`${order.client_name} · ${order.title}`} />
              <PriorityChip
                priority={order.priority}
                className="col-start-1 row-start-2 justify-self-start @min-[26rem]:row-span-2 @min-[26rem]:row-start-1"
              />
              <p className="col-start-1 row-start-3 text-xs text-muted-foreground tabular-nums @min-[14rem]:col-span-3 @min-[26rem]:col-span-1 @min-[26rem]:col-start-2 @min-[26rem]:row-start-2">
                {formatDateTime(order.scheduled_start) ?? "Sin fecha"}
              </p>
              <div className="relative z-10 row-start-4 justify-self-start @min-[14rem]:col-start-3 @min-[14rem]:row-start-2 @min-[14rem]:justify-self-end @min-[26rem]:row-span-2 @min-[26rem]:row-start-1">
                <WorkOrderAssignDialog order={{ ...order, technician_id: null }} />
              </div>
              {order.description ? (
                <div className="col-span-full grid grid-rows-[0fr] opacity-0 transition-[grid-template-rows,opacity] duration-200 ease-out group-focus-within:grid-rows-[1fr] group-focus-within:opacity-100 group-hover:grid-rows-[1fr] group-hover:opacity-100">
                  <p className="min-h-0 overflow-hidden">
                    <span className="block truncate pb-1.5 text-xs text-muted-foreground">{order.description}</span>
                  </p>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {collapsible ? (
        <CollapseToggle
          expanded={expanded}
          total={pending.next.length}
          controls={listId}
          onToggle={() => setExpanded((open) => !open)}
        />
      ) : null}
      </CalendarDialogProvider>
    </BentoCard>
  );
}

/* Texto de la fila como botón; su ::after cubre toda la fila (z-0). */
function RowButton({ id, text }: { id: string; text: string }) {
  const { openOrder } = useCalendarDialog();
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(event) => openOrder(id, event.currentTarget)}
      data-order-id={id}
      className="col-span-full row-start-1 min-w-0 rounded-sm text-left font-medium text-text-strong group-hover:text-struct after:absolute after:inset-0 after:rounded-sm after:content-[''] @min-[26rem]:col-span-1 @min-[26rem]:col-start-2"
    >
      <TruncatedText multiline text={text} className="line-clamp-2 @min-[26rem]:line-clamp-1" />
    </button>
  );
}
