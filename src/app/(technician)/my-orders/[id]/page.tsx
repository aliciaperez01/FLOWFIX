import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft, MapPin, Phone } from "lucide-react";

import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { PriorityChip } from "@/components/flow/priority";
import { StatusBadge } from "@/components/flow/status-badge";
import { WorkOrderCompleteForm } from "@/components/work-orders/work-order-complete-form";
import { WorkOrderHistory } from "@/components/work-orders/work-order-history";
import { WorkOrderStartDialog } from "@/components/work-orders/work-order-start-dialog";
import { WorkOrderPhotos } from "@/components/work-orders/work-order-photos";
import { requireRole } from "@/lib/auth/session";
import { listWorkOrderPhotos } from "@/lib/photos/queries";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/work-orders/dates";
import { getMyWorkOrder, listMyWorkOrderHistory } from "@/lib/work-orders/queries";

type Props = { params: Promise<{ id: string }> };

/* Guard antes de leer; una orden ajena o inexistente da 404 sin datos (RN-05). */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireRole("technician");
  const order = await getMyWorkOrder((await params).id);
  if (!order) notFound();
  return { title: `Orden ${order.code}` };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

const SECTION_CLASS = "flex flex-col gap-3 rounded-md border border-line bg-panel p-[min(1rem,5vw)]";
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
 * Detalle de una orden propia (F-OT-4) con iniciar y completar (F-OT-5) e
 * historial de solo lectura (F-OT-6).
 * La consulta filtra por el técnico actual además de la RLS: si no es suya,
 * notFound() antes de renderizar ningún dato.
 */
export default async function MyOrderDetailPage({ params }: Props) {
  await requireRole("technician");
  const order = await getMyWorkOrder((await params).id);
  if (!order) notFound();
  const [history, photos] = await Promise.all([listMyWorkOrderHistory(order.id), listWorkOrderPhotos(order.id)]);
  if (!history) notFound();
  const inProgress = order.status === "in_progress";

  const date = (iso: string | null) => formatDateTime(iso) ?? EMPTY;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/my-orders"
        className="inline-flex min-h-11 items-center gap-2 self-start text-sm text-struct hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Tareas pendientes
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
        {order.status === "assigned" ? (
          <WorkOrderStartDialog order={{ id: order.id, code: order.code, title: order.title }} />
        ) : null}

        <section aria-labelledby="client-heading" className={SECTION_CLASS}>
          <h2 id="client-heading" className="text-base font-semibold text-text-strong">
            Cliente
          </h2>
          <p className="text-sm font-medium break-words text-text-strong">{order.client_name}</p>
          {order.client_address ? (
            /* Con teléfono debajo no lleva margen inferior negativo: las dos áreas táctiles no se solapan. */
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.client_address)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                "-mt-3 inline-flex items-start gap-2 self-start py-3 text-sm text-text-strong underline decoration-line-strong underline-offset-4 hover:decoration-current",
                !order.client_phone && "-mb-3",
              )}
            >
              <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {order.client_address}
                <span className="sr-only"> (abre el mapa en otra pestaña)</span>
              </span>
            </a>
          ) : null}
          {order.client_phone ? (
            <a
              href={`tel:${order.client_phone.replace(/\s+/g, "")}`}
              className="-my-3 inline-flex items-start gap-2 self-start py-3 text-sm text-text-strong tabular-nums underline decoration-line-strong underline-offset-4 hover:decoration-current"
            >
              <Phone aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span>{order.client_phone}</span>
            </a>
          ) : null}
        </section>

        <section aria-labelledby="order-heading" className={SECTION_CLASS}>
          <h2 id="order-heading" className="text-base font-semibold text-text-strong">
            Trabajo
          </h2>
          <p className="text-sm whitespace-pre-line text-text-strong [overflow-wrap:anywhere]">
            {order.description ?? <span className="text-muted-foreground">Sin descripción.</span>}
          </p>
          <dl className="grid gap-3 sm:grid-cols-2">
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

        {/* Fotos (F-OT-8): editables en curso, justo antes de completar; después, solo lectura. */}
        {inProgress || photos.length ? (
          <WorkOrderPhotos orderId={order.id} photos={photos} editable={inProgress} headingId="photos-heading" />
        ) : null}

        {inProgress ? (
          <section aria-labelledby="complete-heading" className={SECTION_CLASS}>
            <h2 id="complete-heading" className="text-base font-semibold text-text-strong">
              Completar
            </h2>
            <WorkOrderCompleteForm orderId={order.id} />
          </section>
        ) : null}

        <section aria-labelledby="history-heading" className={SECTION_CLASS}>
          <h2 id="history-heading" className="text-base font-semibold text-text-strong">
            Historial
          </h2>
          <WorkOrderHistory entries={history} />
        </section>
      </ActionAnnouncer>
    </div>
  );
}
