import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft, MapPin, Phone } from "lucide-react";

import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { PriorityChip } from "@/components/flow/priority";
import { StatusBadge } from "@/components/flow/status-badge";
import { WorkOrderAssignDialog } from "@/components/work-orders/work-order-assign-dialog";
import { WorkOrderCancelDialog } from "@/components/work-orders/work-order-cancel-dialog";
import { WorkOrderFormDialog } from "@/components/work-orders/work-order-form-dialog";
import { WorkOrderHistory } from "@/components/work-orders/work-order-history";
import { requireRole } from "@/lib/auth/session";
import { formatScheduled } from "@/lib/work-orders/dates";
import { getWorkOrder, listWorkOrderHistory, listWorkOrderOptions } from "@/lib/work-orders/queries";

type Props = { params: Promise<{ id: string }> };

/* Guard antes de leer; id no válido o inexistente → 404 sin datos (RN-05). */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireRole("admin");
  const order = await getWorkOrder((await params).id);
  if (!order) notFound();
  return { title: `Orden ${order.code}` };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

const SECTION_CLASS = "flex flex-col gap-3 rounded-md border border-line bg-panel p-4";
const EMPTY = <span className="text-muted-foreground">—</span>;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm text-text-strong tabular-nums">{children}</dd>
    </div>
  );
}

/*
 * Detalle de una orden para el admin (F-OT-6): datos, acciones según el estado
 * (las mismas de la lista, SPEC §4) e historial de solo lectura.
 */
export default async function WorkOrderDetailPage({ params }: Props) {
  await requireRole("admin");
  const order = await getWorkOrder((await params).id);
  if (!order) notFound();
  const [history, options] = await Promise.all([
    listWorkOrderHistory(order.id),
    listWorkOrderOptions(),
  ]);
  const isFinal = order.status === "completed" || order.status === "cancelled";
  const canAssign = order.status === "pending" || order.status === "assigned";

  const date = (iso: string | null) => formatScheduled(iso) ?? EMPTY;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/work-orders"
        className="inline-flex min-h-11 items-center gap-2 self-start text-sm text-struct hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Órdenes de trabajo
      </Link>

      <header className="flex flex-col gap-2">
        <p className="font-mono text-sm text-text-strong">{order.code}</p>
        <h1 className="text-2xl font-semibold text-text-strong">{order.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <PriorityChip priority={order.priority} />
          <StatusBadge status={order.status} />
        </div>
      </header>

      <ActionAnnouncer>
        {isFinal ? null : (
          <div className="flex flex-wrap gap-2">
            <WorkOrderFormDialog order={order} />
            {canAssign ? <WorkOrderAssignDialog order={order} technicians={options.technicians} /> : null}
            <WorkOrderCancelDialog order={order} />
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-6">
            <section aria-labelledby="client-heading" className={SECTION_CLASS}>
              <h2 id="client-heading" className="text-base font-semibold text-text-strong">
                Cliente
              </h2>
              <p className="text-sm font-medium text-text-strong">{order.client_name}</p>
              {order.client_address ? (
                <p className="flex items-start gap-2 text-sm text-text-strong">
                  <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <span>{order.client_address}</span>
                </p>
              ) : null}
              {order.client_phone ? (
                <p className="flex items-start gap-2 text-sm text-text-strong tabular-nums">
                  <Phone aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <span>{order.client_phone}</span>
                </p>
              ) : null}
            </section>

            <section aria-labelledby="order-heading" className={SECTION_CLASS}>
              <h2 id="order-heading" className="text-base font-semibold text-text-strong">
                Trabajo
              </h2>
              <p className="text-sm whitespace-pre-line text-text-strong">
                {order.description ?? <span className="text-muted-foreground">Sin descripción.</span>}
              </p>
              <dl className="grid gap-3 sm:grid-cols-2">
                <Field label="Técnico">{order.technician_name ?? EMPTY}</Field>
                <Field label="Inicio planificado">{date(order.scheduled_start)}</Field>
                <Field label="Fin planificado">{date(order.scheduled_end)}</Field>
                <Field label="Iniciada">{date(order.started_at)}</Field>
                <Field label="Completada">{date(order.completed_at)}</Field>
              </dl>
              {order.resolution_notes ? (
                <div className="flex flex-col gap-0.5">
                  <h3 className="text-xs font-medium text-muted-foreground">Notas de resolución</h3>
                  <p className="text-sm whitespace-pre-line text-text-strong">{order.resolution_notes}</p>
                </div>
              ) : null}
            </section>
          </div>

          <section aria-labelledby="history-heading" className={`${SECTION_CLASS} self-start`}>
            <h2 id="history-heading" className="text-base font-semibold text-text-strong">
              Historial
            </h2>
            <WorkOrderHistory entries={history} />
          </section>
        </div>
      </ActionAnnouncer>
    </div>
  );
}
