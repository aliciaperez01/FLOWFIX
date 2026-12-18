import Link from "next/link";

import { PRIORITY_LABEL, PRIORITY_VAR } from "@/components/flow/priority";
import { STATUS_LABEL } from "@/components/flow/status-badge";
import type { PlanningEntry } from "@/lib/planning/board";
import { assignLanes, AXIS, clipInterval, occupiedInterval, type Interval, type Slot } from "@/lib/planning/slots";
import { formatTime } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";

/*
 * Piezas compartidas de las vistas Día y Técnico (§6.4, disposición compacta
 * de #53): barra de orden de una línea, hueco libre y línea de tiempo de la
 * eje (7:00–22:00, #65). El detalle completo va en el `title` (tooltip) y en el texto para
 * lectores de pantalla; al pulsar, el detalle de la orden.
 */

export const timeRange = (start: string, end: string | null) =>
  end ? `${formatTime(start)}–${formatTime(end)}` : formatTime(start);

/*
 * Hora visible: lo que ocupa la orden ese día dentro del eje (en las de
 * varios días, cada día su tramo); si queda fuera, su hora real.
 */
export function entryTime(order: PlanningEntry) {
  if (order.dayStart && order.dayEnd) return timeRange(order.dayStart, order.dayEnd);
  return order.scheduled_start ? timeRange(order.scheduled_start, order.scheduled_end) : "—";
}

/* Descripción completa para lectores de pantalla y `title`. */
export function orderDescription(order: PlanningEntry) {
  return `${order.continued ? "En proceso. " : ""}${entryTime(order)}, ${order.client_name}: ${order.title}. Prioridad ${PRIORITY_LABEL[order.priority].toLowerCase()}. ${STATUS_LABEL[order.status]}. ${order.code}`;
}

/* Etiqueta visible de los días de continuación de una orden de varios días. */
export function InProcessTag({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "shrink-0 rounded-full bg-line px-1.5 font-sans text-[0.5625rem] leading-3.5 font-bold tracking-wide text-text-strong uppercase",
        className,
      )}
    >
      En proceso
    </span>
  );
}

/*
 * Barra de orden de una línea: franja de prioridad, hora y cliente recortados.
 * Urgentes con borde rojo. Tooltip nativo con la descripción completa.
 * `wrap` (diálogos): nada se recorta; lo que no cabe baja de línea.
 */
export function PlanOrderCard({
  order,
  className,
  dense = false,
  wrap = false,
}: {
  order: PlanningEntry;
  className?: string;
  wrap?: boolean;
  /* Solo hora (el cliente queda en el tooltip y en la descripción). */
  dense?: boolean;
}) {
  const urgent = order.priority === "urgent";
  const description = orderDescription(order);

  return (
    <Link
      href={`/work-orders/${order.id}`}
      title={description}
      data-priority={order.priority}
      data-urgent={urgent || undefined}
      data-continued={order.continued || undefined}
      className={cn(
        "flex min-w-0 items-center gap-1 overflow-hidden rounded-xs border-l-[3px] border-(--p) bg-panel pr-1.5 pl-1.5 text-[0.6875rem] leading-4 whitespace-nowrap transition-colors hover:bg-hover-row",
        wrap && "flex-wrap overflow-visible px-[min(0.375rem,1.5vw)] whitespace-normal",
        PRIORITY_VAR[order.priority],
        urgent &&
          "bg-[color-mix(in_srgb,var(--p-urgent)_12%,var(--panel))] outline-2 -outline-offset-2 outline-p-urgent hover:bg-[color-mix(in_srgb,var(--p-urgent)_18%,var(--panel))]",
        className,
      )}
    >
      {order.continued ? <InProcessTag className={wrap ? "px-1" : undefined} /> : null}
      <span
        aria-hidden="true"
        className={cn("font-mono text-[0.625rem] text-muted-foreground tabular-nums", !wrap && "shrink-0")}
      >
        {entryTime(order)}
      </span>
      {dense ? null : (
        <span aria-hidden="true" className={cn("min-w-0 font-semibold text-text-strong", wrap ? "wrap-anywhere" : "truncate")}>
          {order.client_name}
        </span>
      )}
      <span className="sr-only">{description}</span>
    </Link>
  );
}

/* Hueco libre (≥ 1 h) con borde discontinuo. */
export function FreeSlot({ slot, className, wrap = false }: { slot: Slot; className?: string; wrap?: boolean }) {
  const range = timeRange(slot.start, slot.end);
  return (
    <span
      title={`Libre ${range}`}
      className={cn(
        "flex min-w-0 items-center gap-1 overflow-hidden rounded-xs border border-dashed border-line-strong px-1.5 text-[0.625rem] leading-4 whitespace-nowrap text-muted-foreground",
        wrap && "flex-wrap overflow-visible",
        className,
      )}
    >
      <span className="font-semibold">Libre</span>
      <span className={cn("font-mono tabular-nums", !wrap && "truncate")}>{range}</span>
    </span>
  );
}

export const AXIS_HOURS = Array.from(
  { length: AXIS.endHour - AXIS.startHour + 1 },
  (_, index) => AXIS.startHour + index,
);

/* Órdenes de `orders` que no ocupan nada del eje `bounds` (de madrugada o de noche). */
function outsideOrders(orders: readonly PlanningEntry[], bounds: Interval): PlanningEntry[] {
  return orders.filter((order) => {
    const interval = occupiedInterval(order);
    return !interval || clipInterval(interval, bounds) === null;
  });
}

/*
 * Órdenes fuera del eje en una sola línea (#65), junto a la tarjeta del
 * técnico en la vista Día: así no añaden altura a la fila. Se ven las
 * primeras `max`; el resto, «+N» con su detalle en el title y para lectores
 * de pantalla (cada orden sigue en Órdenes y en el modal de la vista Técnico).
 */
export function OutsideOrders({
  orders,
  bounds,
  max = 2,
}: {
  orders: readonly PlanningEntry[];
  bounds: Interval;
  max?: number;
}) {
  const outside = outsideOrders(orders, bounds);
  if (outside.length === 0) return null;
  const rest = outside.slice(max);
  const restText = rest.map(orderDescription).join("\n");
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
      <span className="shrink-0 text-[0.625rem] font-semibold text-muted-foreground">Fuera de horario:</span>
      <ul className="flex min-w-0 gap-1">
        {outside.slice(0, max).map((order) => (
          <li key={order.id} className="h-6 w-36 min-w-0 shrink">
            <PlanOrderCard order={order} className="h-full" />
          </li>
        ))}
      </ul>
      {rest.length > 0 ? (
        <span title={restText} className="shrink-0 text-[0.625rem] font-semibold text-muted-foreground tabular-nums">
          +{rest.length}
          <span className="sr-only"> más: {restText}</span>
        </span>
      ) : null}
    </div>
  );
}

/*
 * Línea de tiempo del eje 7:00–22:00 (#65): órdenes solapadas en carriles de
 * `laneRem` de alto, huecos libres (dentro del turno) a toda la altura y
 * líneas de cada hora. Las órdenes fuera del eje se listan debajo («Fuera de horario»).
 * `dense` (celdas de la vista Técnico): esas órdenes, solo con su hora y en
 * fichas que se reparten en la línea; la etiqueta queda para lectores de pantalla.
 */
export function PlanTimeline({
  orders,
  slots,
  bounds,
  laneRem,
  dense = false,
  showOutside = true,
  className,
}: {
  orders: PlanningEntry[];
  slots: Slot[];
  bounds: Interval;
  laneRem: number;
  dense?: boolean;
  /* false: las de fuera del eje las pinta quien llama (OutsideOrders en la cabecera de la fila, #65). */
  showOutside?: boolean;
  className?: string;
}) {
  const span = bounds.end - bounds.start;
  const placed = orders.map((order) => {
    const interval = occupiedInterval(order);
    return { order, clipped: interval ? clipInterval(interval, bounds) : null };
  });
  const inside = placed.filter(
    (item): item is { order: PlanningEntry; clipped: Interval } => item.clipped !== null,
  );
  const outside = placed.filter((item) => item.clipped === null).map((item) => item.order);
  const { lanes, count } = assignLanes(inside.map((item) => item.clipped));
  const position = ({ start, end }: Interval) => ({
    left: `${((start - bounds.start) / span) * 100}%`,
    width: `${((end - start) / span) * 100}%`,
  });
  const entries = [
    ...inside.map((item, index) => ({ kind: "order" as const, start: item.clipped.start, item, index })),
    ...slots.map((slot) => ({ kind: "slot" as const, start: new Date(slot.start).getTime(), slot })),
  ].sort((a, b) => a.start - b.start);

  return (
    <div className={cn("flex min-w-0 flex-col gap-1 rounded-sm p-1 neo-inset", className)}>
      <div
        className="relative"
        style={{ height: `${count * laneRem}rem` }}
      >
        {/* Una línea por hora; en las celdas estrechas (`dense`), cada 3 h. */}
        {AXIS_HOURS.slice(1, -1)
          .filter((hour) => !dense || (hour - AXIS.startHour) % 3 === 0)
          .map((hour) => (
            <span
              key={hour}
              aria-hidden="true"
              className="absolute inset-y-0 w-px bg-line"
              style={{ left: `${((hour - AXIS.startHour) / (AXIS.endHour - AXIS.startHour)) * 100}%` }}
            />
          ))}
        <ol className="contents">
          {entries.map((entry) =>
            entry.kind === "order" ? (
              <li
                key={entry.item.order.id}
                className="absolute p-px"
                style={{
                  ...position(entry.item.clipped),
                  top: `${lanes[entry.index] * laneRem}rem`,
                  height: `${laneRem}rem`,
                }}
              >
                <PlanOrderCard order={entry.item.order} className="h-full" />
              </li>
            ) : (
              <li
                key={entry.slot.start}
                className="absolute inset-y-0 p-px"
                style={position({ start: entry.start, end: new Date(entry.slot.end).getTime() })}
              >
                <FreeSlot slot={entry.slot} className="h-full" />
              </li>
            ),
          )}
        </ol>
      </div>

      {showOutside && outside.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1">
          <span className={cn("text-[0.625rem] font-semibold text-muted-foreground", dense && "sr-only")}>
            Fuera de horario:
          </span>
          <ul className="flex min-w-0 flex-wrap gap-1">
            {outside.map((order) => (
              <li key={order.id} className={cn("max-w-full", dense ? "h-4" : "h-5 w-36")}>
                <PlanOrderCard order={order} dense={dense} className="h-full" />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
