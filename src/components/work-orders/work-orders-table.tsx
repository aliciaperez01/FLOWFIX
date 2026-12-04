import Link from "next/link";

import { PriorityDot } from "@/components/flow/priority";
import { StatusBadge } from "@/components/flow/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatScheduled } from "@/lib/work-orders/dates";
import type { WorkOrderOption, WorkOrderRow } from "@/lib/work-orders/queries";
import { WorkOrderAssignDialog } from "./work-order-assign-dialog";
import { WorkOrderCancelDialog } from "./work-order-cancel-dialog";
import { WorkOrderFormDialog } from "./work-order-form-dialog";
import { TruncatedText } from "@/components/flow/truncated-text";

const EMPTY = <span className="text-muted-foreground">—</span>;

/*
 * Orden urgente (§6.3): toda la fila rodeada por un borde rojo de 2px
 * (--p-urgent) con fondo rojo al 10 % (16 % en hover).
 */
const URGENT_ROW =
  "[&>td]:border-y-2 [&>td]:border-p-urgent [&>td]:bg-[color-mix(in_srgb,var(--p-urgent)_10%,var(--panel))] hover:[&>td]:bg-[color-mix(in_srgb,var(--p-urgent)_16%,var(--panel))] [&>td:first-child]:border-l-2 [&>td:last-child]:border-r-2";

function Scheduled({ iso }: { iso: string | null }) {
  const text = formatScheduled(iso);
  return text && iso ? <time dateTime={iso}>{text}</time> : EMPTY;
}

/*
 * Tabla de órdenes (minimalismo, §6.5): prioridad en la primera columna, código
 * en Geist Mono, fechas con cifras tabulares. Las acciones dependen del estado
 * (SPEC §4): completadas y canceladas no se modifican.
 */
export function WorkOrdersTable({
  orders,
  technicians,
}: {
  orders: WorkOrderRow[];
  technicians: WorkOrderOption[];
}) {
  return (
    <div className="overflow-hidden rounded-md border border-line bg-panel transition-colors">
      <Table className="min-w-240" containerLabel="Órdenes de trabajo (desplazable)">
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Prioridad</TableHead>
            <TableHead scope="col">Código</TableHead>
            <TableHead scope="col">Título</TableHead>
            <TableHead scope="col">Cliente</TableHead>
            <TableHead scope="col">Técnico</TableHead>
            <TableHead scope="col">Estado</TableHead>
            <TableHead scope="col">Inicio planificado</TableHead>
            <TableHead scope="col">Fin planificado</TableHead>
            <TableHead scope="col">
              <span className="sr-only">Acciones</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.length === 0 ? (
            <TableRow>
              <TableCell colSpan={9} className="py-8 text-center text-muted-foreground">
                No hay órdenes que coincidan con los filtros.
              </TableCell>
            </TableRow>
          ) : (
            orders.map((order) => {
              const isFinal = order.status === "completed" || order.status === "cancelled";
              const canAssign = order.status === "pending" || order.status === "assigned";
              return (
                <TableRow
                  key={order.id}
                  data-priority={order.priority}
                  className={order.priority === "urgent" ? URGENT_ROW : undefined}
                >
                  <TableCell>
                    <PriorityDot priority={order.priority} />
                  </TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap text-text-strong">
                    {order.code}
                  </TableCell>
                  <TableCell className="font-medium text-text-strong">
                    <Link
                      href={`/work-orders/${order.id}`}
                      className="inline-block max-w-64 rounded-sm align-bottom text-text-strong underline-offset-2 hover:text-struct hover:underline"
                    >
                      <TruncatedText text={order.title} />
                    </Link>
                  </TableCell>
                  <TableCell>
                    <TruncatedText text={order.client_name} className="max-w-48" />
                  </TableCell>
                  <TableCell>
                    {order.technician_name ? <TruncatedText text={order.technician_name} className="max-w-40" /> : EMPTY}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={order.status} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">
                    <Scheduled iso={order.scheduled_start} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">
                    <Scheduled iso={order.scheduled_end} />
                  </TableCell>
                  <TableCell>
                    {isFinal ? null : (
                      <div className="flex justify-end gap-2">
                        <WorkOrderFormDialog order={order} />
                        {canAssign ? <WorkOrderAssignDialog order={order} technicians={technicians} /> : null}
                        <WorkOrderCancelDialog order={order} />
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}
