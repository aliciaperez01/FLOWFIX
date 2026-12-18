import type { WorkOrderStatus } from "@/types/work-order";
import { zonedDateKey } from "./dates";

type GroupableOrder = { status: WorkOrderStatus; scheduled_start: string | null };

export type MyOrdersGroups<T> = {
  inProgress: T[];
  today: T[];
  overdue: T[];
  /* Por día ascendente; `date: null` («Sin fecha») al final. */
  upcoming: { date: string | null; orders: T[] }[];
};

/*
 * Bloques del panel del técnico (§6.4). `today` es un día `YYYY-MM-DD` en la
 * zona de la aplicación. Conserva el orden recibido (urgentes primero), salvo
 * en `today`, que va por hora. En curso manda sobre la fecha.
 */
export function groupMyOrders<T extends GroupableOrder>(orders: readonly T[], today: string): MyOrdersGroups<T> {
  const groups: MyOrdersGroups<T> = { inProgress: [], today: [], overdue: [], upcoming: [] };
  const days = new Map<string, T[]>();
  const undated: T[] = [];

  for (const order of orders) {
    if (order.status === "in_progress") {
      groups.inProgress.push(order);
      continue;
    }
    if (order.status !== "assigned") continue;
    const date = order.scheduled_start ? zonedDateKey(order.scheduled_start) : null;
    if (!date) undated.push(order);
    else if (date === today) groups.today.push(order);
    else if (date < today) groups.overdue.push(order);
    else days.set(date, [...(days.get(date) ?? []), order]);
  }

  const time = (order: T) => new Date(order.scheduled_start as string).getTime();
  groups.today.sort((a, b) => time(a) - time(b));
  groups.upcoming = [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, dayOrders]) => ({ date, orders: dayOrders }));
  if (undated.length > 0) groups.upcoming.push({ date: null, orders: undated });
  return groups;
}
