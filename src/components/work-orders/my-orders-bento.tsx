"use client";

import { useId, useRef, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { CalendarClock, MapPin, TriangleAlert } from "lucide-react";

import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { BentoCard } from "@/components/flow/bento";
import { CollapseToggle } from "@/components/flow/collapse-toggle";
import { PriorityDot } from "@/components/flow/priority";
import { TruncatedText } from "@/components/flow/truncated-text";
import { Button } from "@/components/ui/button";
import { COLLAPSED_ROWS } from "@/lib/planning/board";
import { cn } from "@/lib/utils";
import { formatDateTime, formatDayLong, formatDayShort, formatTime, zonedDateKey } from "@/lib/work-orders/dates";
import type { MyOrdersGroups } from "@/lib/work-orders/my-orders-groups";
import type { MyWorkOrderRow } from "@/lib/work-orders/queries";
import { WorkOrderStartDialog } from "./work-order-start-dialog";

type Order = MyWorkOrderRow;
type HeadingRef = RefObject<HTMLHeadingElement | null>;

const ROW = "min-w-0 rounded-sm neo-inset";
const URGENT = "outline-2 -outline-offset-2 outline-p-urgent";

/*
 * Panel del técnico en escritorio (§6.4). Las columnas dependen del ancho del
 * panel en rem (@container): con el texto ampliado pasan a una sola.
 */
export function MyOrdersBento({ groups }: { groups: MyOrdersGroups<Order> }) {
  /* Al iniciar una orden, su fila desaparece: el foco pasa a «En curso». */
  const inProgressRef = useRef<HTMLHeadingElement>(null);
  return (
    <ActionAnnouncer>
      <div className="@container">
        <div className="grid grid-cols-1 gap-5 @min-[40rem]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <InProgressBlock orders={groups.inProgress} headingRef={inProgressRef} />
          <TodayBlock orders={groups.today} focusAfterStart={inProgressRef} />
          {groups.overdue.length > 0 ? <OverdueBlock orders={groups.overdue} focusAfterStart={inProgressRef} /> : null}
          <UpcomingBlock days={groups.upcoming} />
        </div>
      </div>
    </ActionAnnouncer>
  );
}

/* Plegado a 6 (§6.4). */
function useCollapse(total: number) {
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const collapsible = total > COLLAPSED_ROWS;
  return {
    listId,
    limit: expanded || !collapsible ? total : COLLAPSED_ROWS,
    toggle: collapsible ? (
      <CollapseToggle
        expanded={expanded}
        total={total}
        controls={listId}
        onToggle={() => setExpanded((open) => !open)}
      />
    ) : null,
  };
}

function Block({
  title,
  count,
  empty,
  danger = false,
  headingRef,
  className,
  children,
}: {
  title: string;
  count: number;
  empty?: string;
  danger?: boolean;
  headingRef?: HeadingRef;
  className?: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <BentoCard aria-labelledby={titleId} className={className}>
      <h2
        ref={headingRef}
        id={titleId}
        tabIndex={headingRef ? -1 : undefined}
        className={cn(
          "flex items-center gap-2 self-start rounded-sm text-base font-semibold focus:outline-2 focus:outline-offset-2 focus:outline-struct",
          danger ? "text-err-fg" : "text-text-strong",
        )}
      >
        {danger ? <TriangleAlert aria-hidden="true" className="size-4 shrink-0" /> : null}
        {title}
        <span className={cn("font-medium tabular-nums", !danger && "text-muted-foreground")}>{count}</span>
      </h2>
      {count === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : children}
    </BentoCard>
  );
}

function TitleLink({ order, className }: { order: Order; className?: string }) {
  return (
    <Link
      href={`/my-orders/${order.id}`}
      className={cn("block min-w-0 rounded-sm py-0.5 font-semibold text-text-strong hover:text-struct hover:underline", className)}
    >
      <TruncatedText multiline text={order.title} className="line-clamp-2 break-words" />
    </Link>
  );
}

function Address({ address }: { address: string | null }) {
  if (!address) return null;
  return (
    <p className="flex items-start gap-1.5 text-muted-foreground">
      <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 break-words">{address}</span>
    </p>
  );
}

/* Añade el fin a `from`: «–15:00» o, si acaba otro día, también su fecha. */
function withEnd(from: string, { scheduled_start: start, scheduled_end: end }: Order): string {
  if (!start || !end) return from;
  return zonedDateKey(start) === zonedDateKey(end)
    ? `${from}–${formatTime(end)}`
    : `${from} – ${formatDateTime(end)}`;
}

function InProgressBlock({ orders, headingRef }: { orders: Order[]; headingRef: HeadingRef }) {
  const { listId, limit, toggle } = useCollapse(orders.length);
  return (
    <Block
      title="En curso"
      count={orders.length}
      empty="No tienes ninguna orden en curso."
      headingRef={headingRef}
    >
      <ul id={listId} className="flex flex-col gap-3">
        {orders.slice(0, limit).map((order) => (
          <li
            key={order.id}
            data-priority={order.priority}
            className={cn(ROW, "flex flex-col gap-2 p-4 text-sm", order.priority === "urgent" && URGENT)}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-mono text-xs text-text-strong">{order.code}</span>
              <PriorityDot priority={order.priority} />
            </div>
            <TitleLink order={order} className="text-base" />
            <TruncatedText text={order.client_name} className="text-text-strong" side="bottom" />
            <Address address={order.client_address} />
            <p className="flex items-start gap-1.5 text-muted-foreground tabular-nums">
              <CalendarClock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0">{withEnd(formatDateTime(order.scheduled_start) ?? "Sin fecha planificada", order)}</span>
            </p>
            <Button asChild className="mt-1 self-start">
              <Link href={`/my-orders/${order.id}`}>
                Abrir y completar<span className="sr-only"> {order.code}</span>
              </Link>
            </Button>
          </li>
        ))}
      </ul>
      {toggle}
    </Block>
  );
}

function TodayBlock({ orders, focusAfterStart }: { orders: Order[]; focusAfterStart: HeadingRef }) {
  const { listId, limit, toggle } = useCollapse(orders.length);
  return (
    <Block title="Hoy" count={orders.length} empty="No te quedan órdenes por iniciar hoy.">
      <ul id={listId} className="flex flex-col gap-2.5">
        {orders.slice(0, limit).map((order) => (
          <li
            key={order.id}
            data-priority={order.priority}
            className={cn(ROW, "flex flex-col gap-1 px-3.5 py-3 text-sm", order.priority === "urgent" && URGENT)}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold text-text-strong tabular-nums">
                {order.scheduled_start ? withEnd(formatTime(order.scheduled_start), order) : null}
              </span>
              <PriorityDot priority={order.priority} />
            </div>
            <TitleLink order={order} />
            <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
              <div className="flex min-w-0 flex-[1_1_10rem] flex-col gap-1">
                <TruncatedText text={order.client_name} className="text-text-strong" side="bottom" />
                <Address address={order.client_address} />
              </div>
              <WorkOrderStartDialog order={order} compact focusAfterStart={focusAfterStart} />
            </div>
          </li>
        ))}
      </ul>
      {toggle}
    </Block>
  );
}

function OverdueBlock({ orders, focusAfterStart }: { orders: Order[]; focusAfterStart: HeadingRef }) {
  const { listId, limit, toggle } = useCollapse(orders.length);
  return (
    <Block title="Atrasadas" count={orders.length} danger className="col-span-full">
      <ul id={listId} className="flex flex-col gap-2.5">
        {orders.slice(0, limit).map((order) => (
          <li
            key={order.id}
            data-priority={order.priority}
            className={cn(
              ROW,
              "flex flex-wrap items-center gap-x-4 gap-y-2 px-3.5 py-3 text-sm",
              order.priority === "urgent" && URGENT,
            )}
          >
            <div className="min-w-0 flex-[1_1_16rem]">
              <TitleLink order={order} />
              <p className="text-err-fg tabular-nums">{formatDateTime(order.scheduled_start)}</p>
            </div>
            <div className="min-w-0 flex-[1_1_16rem]">
              <TruncatedText text={order.client_name} className="text-text-strong" side="bottom" />
              <Address address={order.client_address} />
            </div>
            <PriorityDot priority={order.priority} />
            <WorkOrderStartDialog order={order} compact focusAfterStart={focusAfterStart} />
          </li>
        ))}
      </ul>
      {toggle}
    </Block>
  );
}

function UpcomingBlock({ days }: { days: MyOrdersGroups<Order>["upcoming"] }) {
  const total = days.reduce((sum, day) => sum + day.orders.length, 0);
  const { listId, limit, toggle } = useCollapse(total);
  /* El plegado cuenta órdenes, no días: el recuento de cada día es el total. */
  const visible = days
    .map((day, index) => {
      const before = days.slice(0, index).reduce((sum, previous) => sum + previous.orders.length, 0);
      return { date: day.date, count: day.orders.length, orders: day.orders.slice(0, Math.max(0, limit - before)) };
    })
    .filter((day) => day.orders.length > 0);

  return (
    <Block title="Próximos días" count={total} empty="No tienes órdenes para los próximos días." className="col-span-full">
      <ul
        id={listId}
        className="grid grid-cols-1 gap-x-5 gap-y-4 @min-[32rem]:grid-cols-2 @min-[44rem]:grid-cols-3"
      >
        {visible.map((day) => (
          <li key={day.date ?? "undated"} className="flex min-w-0 flex-col gap-2">
            <h3 className="text-sm font-semibold text-text-strong">
              {day.date ? (
                <>
                  <span aria-hidden="true">{formatDayShort(day.date)}</span>
                  <span className="sr-only">{formatDayLong(day.date)}</span>
                </>
              ) : (
                "Sin fecha"
              )}{" "}
              <span className="font-medium text-muted-foreground tabular-nums">· {day.count}</span>
            </h3>
            <ul className="flex flex-col gap-2">
              {day.orders.map((order) => (
                <li
                  key={order.id}
                  data-priority={order.priority}
                  className={cn(ROW, "flex flex-col gap-0.5 px-3 py-2.5 text-sm", order.priority === "urgent" && URGENT)}
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {order.scheduled_start ? (
                      <span className="text-muted-foreground tabular-nums">{formatTime(order.scheduled_start)}</span>
                    ) : null}
                    <PriorityDot priority={order.priority} />
                  </div>
                  <TitleLink order={order} />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {toggle}
    </Block>
  );
}
