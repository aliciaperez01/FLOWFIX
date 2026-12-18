"use client";

import { formatDayLong, formatDayShort } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";
import { useCalendarDialog } from "./calendar-context";
import { DAY_VISIBLE, countLabel, type BoardDay } from "./day-labels";
import { OrderCard, type BoardOrder } from "./order-card";

/* Piezas de un día compartidas por Semana (móvil y escritorio), Mes y el modal del día (#41). */

/*
 * Día abreviado, «Hoy» y número de órdenes (sin recortar), y la barra de
 * avance del día con su texto «x/y hechas» (completadas / total).
 */
export function DayHeader({ day }: { day: BoardDay }) {
  const total = day.items.length;
  const done = day.items.filter((order) => order.status === "completed").length;

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 px-1 pt-0.5">
        <span className="text-[0.8125rem] font-bold whitespace-nowrap text-text-strong">
          {formatDayShort(day.date)}
        </span>
        <span className="text-[0.6875rem] whitespace-nowrap text-muted-foreground tabular-nums">
          {day.isToday ? (
            <span className="mr-1.5 font-bold tracking-widest text-struct uppercase">Hoy</span>
          ) : null}
          {countLabel(total)}
        </span>
      </div>
      {total > 0 ? (
        <div className="flex flex-wrap items-center gap-x-2 px-1">
          <span aria-hidden="true" className="h-1 min-w-6 flex-1 overflow-hidden rounded-full bg-line">
            <span
              className="block h-full bg-[linear-gradient(90deg,var(--struct),var(--accent))]"
              style={{ width: `${(done / total) * 100}%` }}
            />
          </span>
          <span className="text-[0.6875rem] whitespace-nowrap text-muted-foreground tabular-nums">
            {done}/{total} hechas
          </span>
        </div>
      ) : null}
    </>
  );
}

export function EmptyDay() {
  return <p className="px-1 py-2 text-xs text-muted-foreground">Sin órdenes</p>;
}

export function OrderList({ orders, className }: { orders: BoardOrder[]; className?: string }) {
  return (
    <ul className={cn("flex flex-col gap-2", className)}>
      {orders.map((order) => (
        <li key={`${order.id}-${order.dayStart ?? ""}`}>
          <OrderCard order={order} />
        </li>
      ))}
    </ul>
  );
}

/* Hasta `DAY_VISIBLE` órdenes y «+N más», que abre el modal del día (sin scroll interno). */
export function DayOrders({ day }: { day: BoardDay }) {
  const { openDay } = useCalendarDialog();
  if (day.items.length === 0) return <EmptyDay />;
  const rest = day.items.length - DAY_VISIBLE;

  return (
    <>
      <OrderList orders={day.items.slice(0, DAY_VISIBLE)} />
      {rest > 0 ? (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={(event) => openDay([day.date], event.currentTarget)}
          className="self-start rounded-sm px-1 py-1 text-xs font-semibold text-struct hover:underline"
        >
          +{rest} más<span className="sr-only"> el {formatDayLong(day.date)}</span>
        </button>
      ) : null}
    </>
  );
}

/*
 * Aviso discreto de la cabecera (#41): el calendario solo muestra lunes a
 * viernes; si hay órdenes en sábado o domingo, «N en fin de semana» abre el
 * modal con esos días. Sin órdenes, no se muestra.
 */
export function WeekendNotice({ days }: { days: BoardDay[] }) {
  const { openDay } = useCalendarDialog();
  const withOrders = days.filter((day) => day.items.length > 0);
  const total = withOrders.reduce((sum, day) => sum + day.items.length, 0);
  if (total === 0) return null;

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(event) => openDay(withOrders.map((day) => day.date), event.currentTarget)}
      className="inline-flex min-h-9 items-center rounded-full bg-line px-3 text-xs font-semibold text-text-strong transition-[background-color,transform] duration-150 ease-out hover:bg-hover-row active:scale-[0.97]"
    >
      {total} en fin de semana
    </button>
  );
}
