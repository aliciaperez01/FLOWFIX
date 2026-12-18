"use client";

import { useCalendarDialog } from "@/components/dashboard/calendar-context";
import { CalendarDialogProvider } from "@/components/dashboard/calendar-dialog";
import { CompactList, CompactRow, RowActions, RowMeta, RowTrigger } from "@/components/flow/compact-list";
import { PriorityChip } from "@/components/flow/priority";
import { StatusBadge } from "@/components/flow/status-badge";
import { formatDateTime } from "@/lib/work-orders/dates";
import type { WorkOrderRow } from "@/lib/work-orders/queries";
import { WorkOrderAssignDialog } from "./work-order-assign-dialog";

/*
 * Lista compacta de órdenes (#48), como «Pendientes de asignar» del panel:
 * prioridad, título con código · cliente · técnico, estado e inicio planificado.
 * Urgentes con borde rojo (§6.3). La fila abre el modal de detalle del panel
 * (#41: se pide al abrir, con las acciones según el estado y enlace a la
 * página de la orden). «Asignar»/«Reasignar» es un control hermano (desde md).
 *
 * Disposición según el ancho de la lista en rem (@container), no del viewport,
 * para que también se reorganice con el texto ampliado (WCAG 1.4.4):
 * < 13rem: todo apilado en una columna.
 * < 40rem: título a todo el ancho, debajo prioridad · fecha · estado y, desde md, la acción.
 * ≥ 40rem: prioridad | título | estado | fecha | acción.
 */
export function WorkOrdersList({ orders }: { orders: WorkOrderRow[] }) {
  return (
    <CalendarDialogProvider days={[]}>
      <div className="@container">
        <CompactList
          label="Órdenes de trabajo"
          empty={orders.length === 0 ? "No hay órdenes que coincidan con los filtros." : null}
        >
          {orders.map((order) => (
            <OrderRow key={order.id} order={order} />
          ))}
        </CompactList>
      </div>
    </CalendarDialogProvider>
  );
}

function OrderRow({ order }: { order: WorkOrderRow }) {
  const { openOrder } = useCalendarDialog();
  const canAssign = order.status === "pending" || order.status === "assigned";
  const scheduled = formatDateTime(order.scheduled_start);

  return (
    <CompactRow
      urgent={order.priority === "urgent"}
      data-priority={order.priority}
      className="grid-cols-1 @min-[13rem]:grid-cols-[auto_minmax(0,1fr)_auto] @min-[40rem]:grid-cols-[6rem_minmax(0,1fr)_7.5rem_8.5rem_6.5rem]"
    >
      <div className="row-start-1 min-w-0 @min-[13rem]:col-span-3 @min-[40rem]:col-span-1 @min-[40rem]:col-start-2">
        <RowTrigger text={order.title} onOpen={(trigger) => openOrder(order.id, trigger)} />
        <RowMeta>
          <span className="font-mono">{order.code}</span>
          {` · ${order.client_name} · ${order.technician_name ?? "Sin técnico"}`}
        </RowMeta>
      </div>
      <span className="col-start-1 row-start-2 @min-[40rem]:row-start-1">
        <PriorityChip priority={order.priority} />
      </span>
      <span className="row-start-3 @min-[13rem]:col-start-3 @min-[13rem]:row-start-2 @min-[13rem]:justify-self-end @min-[40rem]:row-start-1 @min-[40rem]:justify-self-start">
        <StatusBadge status={order.status} />
      </span>
      <span className="row-start-4 truncate @min-[13rem]:col-start-2 @min-[13rem]:row-start-2 text-xs text-muted-foreground tabular-nums @min-[40rem]:col-start-4 @min-[40rem]:row-start-1 @min-[40rem]:text-sm @min-[40rem]:text-text">
        {scheduled && order.scheduled_start ? (
          <time dateTime={order.scheduled_start}>{scheduled}</time>
        ) : (
          "Sin fecha"
        )}
      </span>
      {canAssign ? (
        <RowActions className="row-start-5 hidden @min-[13rem]:col-span-3 @min-[13rem]:col-start-1 @min-[13rem]:row-start-3 md:flex @min-[40rem]:col-span-1 @min-[40rem]:col-start-5 @min-[40rem]:row-start-1">
          <WorkOrderAssignDialog order={order} />
        </RowActions>
      ) : null}
    </CompactRow>
  );
}
