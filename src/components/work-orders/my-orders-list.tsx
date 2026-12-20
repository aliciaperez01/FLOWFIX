import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarClock, ChevronRight, MapPin } from "lucide-react";

import { PriorityDot } from "@/components/flow/priority";
import { StatusBadge } from "@/components/flow/status-badge";
import { cn } from "@/lib/utils";
import { formatDateTime, formatDayLong, formatDayShort } from "@/lib/work-orders/dates";
import type { MyOrdersGroups } from "@/lib/work-orders/my-orders-groups";
import type { MyWorkOrderRow } from "@/lib/work-orders/queries";
import { TruncatedText } from "@/components/flow/truncated-text";

/* Urgente (§6.3): borde rojo de 2px con fondo rojo al 10 % (16 % en hover). */
const URGENT_CARD =
  "border-2 border-p-urgent bg-[color-mix(in_srgb,var(--p-urgent)_10%,var(--panel))] hover:bg-[color-mix(in_srgb,var(--p-urgent)_16%,var(--panel))]";

/*
 * Lista de órdenes del técnico (F-OT-4) en tarjetas, sin tablas: se usa en
 * campo, en el móvil. Cada tarjeta entera es el enlace al detalle.
 */
export function MyOrdersList({ orders, emptyMessage }: { orders: MyWorkOrderRow[]; emptyMessage: string }) {
  if (orders.length === 0) {
    return (
      <p className="rounded-md border border-line bg-panel px-4 py-8 text-center text-sm text-muted-foreground">
        {emptyMessage}
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-3" aria-label="Tareas pendientes">
      {orders.map((order) => (
        <OrderCard key={order.id} order={order} />
      ))}
    </ul>
  );
}

/*
 * Activas por debajo de 1024 px (§6.4): las mismas tarjetas agrupadas con
 * encabezados. Los grupos vacíos no se muestran.
 */
export function MyOrdersGroupedList({ groups }: { groups: MyOrdersGroups<MyWorkOrderRow> }) {
  const sections: { key: string; heading: ReactNode; orders: MyWorkOrderRow[] }[] = [
    { key: "in-progress", heading: "En curso", orders: groups.inProgress },
    { key: "overdue", heading: "Atrasadas", orders: groups.overdue },
    { key: "today", heading: "Hoy", orders: groups.today },
    ...groups.upcoming.map(({ date, orders }) => ({
      key: date ?? "undated",
      heading: date ? (
        <>
          <span aria-hidden="true">{formatDayShort(date)}</span>
          <span className="sr-only">{formatDayLong(date)}</span>
        </>
      ) : (
        "Sin fecha"
      ),
      orders,
    })),
  ];

  return (
    <section aria-label="Tareas pendientes" className="flex flex-col gap-6">
      {sections
        .filter(({ orders }) => orders.length > 0)
        .map(({ key, heading, orders }) => {
          /* Prefijo propio: el bento convive en el DOM, oculto por CSS. */
          const headingId = `my-orders-list-${key}`;
          return (
            <div key={key} className="flex flex-col gap-3">
              <h2 id={headingId} className="text-base font-semibold text-text-strong">
                {heading}
              </h2>
              <ul className="flex flex-col gap-3" aria-labelledby={headingId}>
                {orders.map((order) => (
                  <OrderCard key={order.id} order={order} />
                ))}
              </ul>
            </div>
          );
        })}
    </section>
  );
}

function OrderCard({ order }: { order: MyWorkOrderRow }) {
  const scheduled = formatDateTime(order.scheduled_start);
  return (
    <li className="@container">
      <Link
        href={`/my-orders/${order.id}`}
        data-priority={order.priority}
        className={cn(
          "flex items-center gap-3 rounded-md border border-line bg-panel p-[min(1rem,5vw)] transition-colors hover:border-struct",
          order.priority === "urgent" && URGENT_CARD,
        )}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="font-mono text-xs text-text-strong">{order.code}</span>
            <PriorityDot priority={order.priority} />
            <StatusBadge status={order.status} />
          </div>
          <TruncatedText text={order.title} className="text-base font-semibold text-text-strong" />
          <TruncatedText text={order.client_name} className="text-sm text-text-strong" side="bottom" />
          {order.client_address ? (
            <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
              <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>{order.client_address}</span>
            </p>
          ) : null}
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums">
            <CalendarClock aria-hidden="true" className="size-4 shrink-0" />
            <span>{scheduled ?? "Sin fecha planificada"}</span>
          </p>
        </div>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground @max-[10rem]:hidden" />
      </Link>
    </li>
  );
}
