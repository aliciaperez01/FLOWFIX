"use client";

import { useCalendarDialog } from "@/components/dashboard/calendar-context";
import { CalendarDialogProvider } from "@/components/dashboard/calendar-dialog";
import { CompactList, CompactRow, RowActions, RowMeta, RowTrigger } from "@/components/flow/compact-list";
import { PriorityChip } from "@/components/flow/priority";
import { StatusBadge } from "@/components/flow/status-badge";
import { formatDateTime } from "@/lib/work-orders/dates";
import type { WorkOrderOption, WorkOrderRow } from "@/lib/work-orders/queries";
import { WorkOrderAssignDialog } from "./work-order-assign-dialog";

/*
 * Lista compacta de órdenes (#48), como «Pendientes de asignar» del panel:
 * prioridad, título con código · cliente · técnico, estado e inicio planificado.
 * Urgentes con borde rojo (§6.3). La fila abre el modal de detalle del panel
 * (#41: se pide al abrir, con las acciones según el estado y enlace a la
 * página de la orden). «Asignar»/«Reasignar» es un control hermano (desde md).
 *
 * ≤ md: título a todo el ancho y debajo prioridad · fecha · estado.
 * ≥ md: prioridad | título | estado | fecha | acción.
 */
export function WorkOrdersList({
  orders,
  technicians,
}: {
  orders: WorkOrderRow[];
  technicians: WorkOrderOption[];
}) {
  return (
    <CalendarDialogProvider days={[]}>
      <CompactList
        label="Órdenes de trabajo"
        empty={orders.length === 0 ? "No hay órdenes que coincidan con los filtros." : null}
      >
        {orders.map((order) => (
          <OrderRow key={order.id} order={order} technicians={technicians} />
        ))}
      </CompactList>
    </CalendarDialogProvider>
  );
}

function OrderRow({ order, technicians }: { order: WorkOrderRow; technicians: WorkOrderOption[] }) {
  const { openOrder } = useCalendarDialog();
  const canAssign = order.status === "pending" || order.status === "assigned";
  const scheduled = formatDateTime(order.scheduled_start);

  return (
    <CompactRow
      urgent={order.priority === "urgent"}
      data-priority={order.priority}
      className="grid-cols-[auto_minmax(0,1fr)_auto] md:grid-cols-[6rem_minmax(0,1fr)_7.5rem_8.5rem_6.5rem]"
    >
      <div className="col-span-3 row-start-1 min-w-0 md:col-span-1 md:col-start-2">
        <RowTrigger text={order.title} onOpen={(trigger) => openOrder(order.id, trigger)} />
        <RowMeta>
          <span className="font-mono">{order.code}</span>
          {` · ${order.client_name} · ${order.technician_name ?? "Sin técnico"}`}
        </RowMeta>
      </div>
      <span className="col-start-1 row-start-2 md:row-start-1">
        <PriorityChip priority={order.priority} />
      </span>
      <span className="col-start-3 row-start-2 justify-self-end md:col-start-3 md:row-start-1 md:justify-self-start">
        <StatusBadge status={order.status} />
      </span>
      <span className="col-start-2 row-start-2 truncate text-xs text-muted-foreground tabular-nums md:col-start-4 md:row-start-1 md:text-sm md:text-text">
        {scheduled && order.scheduled_start ? (
          <time dateTime={order.scheduled_start}>{scheduled}</time>
        ) : (
          "Sin fecha"
        )}
      </span>
      <RowActions className="hidden md:col-start-5 md:row-start-1 md:flex">
        {canAssign ? <WorkOrderAssignDialog order={order} technicians={technicians} /> : null}
      </RowActions>
    </CompactRow>
  );
}
