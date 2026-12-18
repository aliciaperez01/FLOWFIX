import type { ReactNode } from "react";
import { MapPin, Phone } from "lucide-react";

import { WorkOrderAssignDialog } from "@/components/work-orders/work-order-assign-dialog";
import { WorkOrderCancelDialog } from "@/components/work-orders/work-order-cancel-dialog";
import { WorkOrderFormDialog } from "@/components/work-orders/work-order-form-dialog";
import { WorkOrderHistory } from "@/components/work-orders/work-order-history";
import { formatDateTime } from "@/lib/work-orders/dates";
import type { WorkOrderDetail } from "@/lib/work-orders/queries";
import { cn } from "@/lib/utils";
import { WORK_ORDER_TYPE_LABEL, type WorkOrderHistoryEntry } from "@/types/work-order";

/*
 * Detalle de una orden para el admin (F-OT-6), compartido por la página
 * `/work-orders/[id]` y el modal del panel (#41): acciones según el estado y
 * secciones de cliente, trabajo e historial. Sin hooks: sirve en servidor y cliente.
 */

const SECTION_CLASS = "flex flex-col gap-3 rounded-md border border-line bg-panel p-[min(1rem,5vw)]";
const EMPTY = <span className="text-muted-foreground">—</span>;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm text-text-strong tabular-nums [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/* Editar, asignar/reasignar y cancelar según el estado (SPEC §4); nada en estados finales. */
export function WorkOrderActions({ order }: { order: WorkOrderDetail }) {
  if (order.status === "completed" || order.status === "cancelled") return null;
  const canAssign = order.status === "pending" || order.status === "assigned";

  return (
    <div className="flex flex-wrap gap-2">
      <WorkOrderFormDialog order={order} />
      {canAssign ? <WorkOrderAssignDialog order={order} /> : null}
      <WorkOrderCancelDialog order={order} />
    </div>
  );
}

/*
 * Cliente, trabajo e historial. `layout="page"`: dos columnas en escritorio;
 * `"dialog"`: una columna. `idPrefix` evita ids repetidos en la misma página.
 * `billing`: sección «Servicios e importe» (F-OT-7), solo en la página del
 * admin; el modal del panel no la recibe.
 */
export function WorkOrderDetailSections({
  order,
  history,
  layout = "page",
  idPrefix = "work-order",
  billing,
  photos,
}: {
  order: WorkOrderDetail;
  history: WorkOrderHistoryEntry[];
  layout?: "page" | "dialog";
  idPrefix?: string;
  billing?: ReactNode;
  /* Fotos de la intervención (F-OT-8): solo en la página de detalle. */
  photos?: ReactNode;
}) {
  const date = (iso: string | null) => formatDateTime(iso) ?? EMPTY;
  const ids = {
    client: `${idPrefix}-client-heading`,
    order: `${idPrefix}-order-heading`,
    history: `${idPrefix}-history-heading`,
  };
  const page = layout === "page";

  return (
    <div className={cn("grid", page ? "gap-6 lg:grid-cols-2" : "gap-4")}>
      <div className={cn("flex min-w-0 flex-col", page ? "gap-6" : "gap-4")}>
        <section aria-labelledby={ids.client} className={SECTION_CLASS}>
          <h2 id={ids.client} className="text-base font-semibold text-text-strong">
            Cliente
          </h2>
          <p className="text-sm font-medium break-words text-text-strong">{order.client_name}</p>
          {order.client_address ? (
            <p className="flex items-start gap-2 text-sm text-text-strong">
              <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{order.client_address}</span>
            </p>
          ) : null}
          {order.client_phone ? (
            <p className="flex items-start gap-2 text-sm text-text-strong tabular-nums">
              <Phone aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span>{order.client_phone}</span>
            </p>
          ) : null}
        </section>

        <section aria-labelledby={ids.order} className={SECTION_CLASS}>
          <h2 id={ids.order} className="text-base font-semibold text-text-strong">
            Trabajo
          </h2>
          <p className="text-sm whitespace-pre-line text-text-strong [overflow-wrap:anywhere]">
            {order.description ?? <span className="text-muted-foreground">Sin descripción.</span>}
          </p>
          <dl className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo">{WORK_ORDER_TYPE_LABEL[order.type]}</Field>
            <Field label="Técnico">{order.technician_name ?? EMPTY}</Field>
            <Field label="Inicio planificado">{date(order.scheduled_start)}</Field>
            <Field label="Fin planificado">{date(order.scheduled_end)}</Field>
            <Field label="Iniciada">{date(order.started_at)}</Field>
            <Field label="Completada">{date(order.completed_at)}</Field>
          </dl>
          {order.resolution_notes ? (
            <div className="flex flex-col gap-0.5">
              <h3 className="text-xs font-medium text-muted-foreground">Notas de resolución</h3>
              <p className="text-sm whitespace-pre-line text-text-strong [overflow-wrap:anywhere]">{order.resolution_notes}</p>
            </div>
          ) : null}
        </section>
        {billing}
        {photos}
      </div>

      <section aria-labelledby={ids.history} className={cn(SECTION_CLASS, "min-w-0", page && "self-start")}>
        <h2 id={ids.history} className="text-base font-semibold text-text-strong">
          Historial
        </h2>
        <WorkOrderHistory entries={history} />
      </section>
    </div>
  );
}
