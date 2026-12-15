import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { WorkOrderBillingSection } from "@/components/billing/work-order-billing";
import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { PriorityChip } from "@/components/flow/priority";
import { StatusBadge } from "@/components/flow/status-badge";
import { WorkOrderActions, WorkOrderDetailSections } from "@/components/work-orders/work-order-detail";
import { WorkOrderPhotos } from "@/components/work-orders/work-order-photos";
import { requireRole } from "@/lib/auth/session";
import { listWorkOrderPhotos } from "@/lib/photos/queries";
import { getWorkOrderBilling, listServices } from "@/lib/billing/queries";
import { getWorkOrder, listWorkOrderHistory } from "@/lib/work-orders/queries";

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

/*
 * Detalle de una orden para el admin (F-OT-6): datos, acciones según el estado
 * (las mismas de la lista, SPEC §4), servicios e importe (F-OT-7, solo aquí:
 * el modal del panel no los carga), fotos del técnico (F-OT-8, solo lectura)
 * e historial de solo lectura. La
 * presentación se comparte con el modal del panel (#41).
 */
export default async function WorkOrderDetailPage({ params }: Props) {
  await requireRole("admin");
  const order = await getWorkOrder((await params).id);
  if (!order) notFound();
  const [history, billing, services, photos] = await Promise.all([
    listWorkOrderHistory(order.id),
    getWorkOrderBilling(order.id),
    listServices("all"),
    listWorkOrderPhotos(order.id),
  ]);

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
        <WorkOrderActions order={order} />
        <WorkOrderDetailSections
          order={order}
          history={history}
          billing={<WorkOrderBillingSection order={order} billing={billing} services={services} />}
          photos={<WorkOrderPhotos orderId={order.id} photos={photos} headingId="work-order-photos-heading" />}
        />
      </ActionAnnouncer>
    </div>
  );
}
