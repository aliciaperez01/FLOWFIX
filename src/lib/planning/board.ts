import type { DashboardOrder } from "@/lib/dashboard/queries";
import {
  freeSlots,
  occupiedInterval,
  occupiedOnDay,
  orderDaySpan,
  type Slot,
} from "@/lib/planning/slots";
import { weekDayKeys, type WeekColumn } from "@/lib/work-orders/dates";

/*
 * Planificación (§6.4): reparte las órdenes ya leídas de la BD en las vistas
 * Día, Semana y Técnico. Funciones puras (sin BD ni sesión).
 */

export type PlanningView = "day" | "week" | "technician";
export const PLANNING_VIEWS: readonly PlanningView[] = ["day", "week", "technician"];

export function parseViewParam(value: string | string[] | undefined): PlanningView {
  const raw = Array.isArray(value) ? value[0] : value;
  return PLANNING_VIEWS.includes(raw as PlanningView) ? (raw as PlanningView) : "week";
}

export type PlanningOrder = DashboardOrder & {
  scheduled_end: string | null;
  technician_id: string | null;
};

export type PlanningTechnician = { id: string; name: string };

/*
 * Orden en un día concreto. `continued`: día de continuación de una orden de
 * varios días (se muestra «En proceso»). `dayStart`/`dayEnd`: lo que ocupa
 * ese día dentro de la jornada (null si queda fuera), para hora y orden.
 */
export type PlanningEntry = PlanningOrder & {
  continued: boolean;
  dayStart: string | null;
  dayEnd: string | null;
};

/*
 * Fila de las vistas Día y Técnico: un técnico activo, «Sin asignar» (`id`
 * null) o un técnico inactivo que aún tiene órdenes en el rango (`inactive`),
 * para que ninguna orden desaparezca. Solo los activos muestran huecos.
 */
export type PlanningRow = { id: string | null; name: string; inactive: boolean };

export type DayRow = { row: PlanningRow; orders: PlanningEntry[]; slots: Slot[] };
export type DayPlan = { date: string; today: string; rows: DayRow[] };

export type TechnicianCell = { date: string; orders: PlanningEntry[]; slots: Slot[] };
export type TechnicianRow = { row: PlanningRow; cells: TechnicianCell[] };
export type TechnicianPlan = {
  monday: string;
  today: string;
  /* Lunes a viernes siempre; sábado y domingo solo con órdenes. */
  days: { date: string; isToday: boolean; count: number }[];
  rows: TechnicianRow[];
};

export type PlanningWeek = { monday: string; today: string; days: WeekColumn<PlanningEntry>[] };

const toIso = (ms: number) => new Date(ms).toISOString();

/*
 * Entradas de `date`: cada orden que abarca ese día (de su inicio al último
 * instante ocupado), por hora de ocupación en el día y luego por código.
 */
export function entriesForDay(date: string, orders: readonly PlanningOrder[]): PlanningEntry[] {
  const entries: { entry: PlanningEntry; sortKey: number }[] = [];
  for (const order of orders) {
    const span = orderDaySpan(order);
    if (!span || date < span.first || date > span.last) continue;
    const continued = date !== span.first;
    /* Solo las de varios días muestran su tramo del día; las de un día, su hora real. */
    const onDay = span.first !== span.last ? occupiedOnDay(order, date) : null;
    entries.push({
      entry: {
        ...order,
        continued,
        dayStart: onDay ? toIso(onDay.start) : null,
        dayEnd: onDay ? toIso(onDay.end) : null,
      },
      /* Sin tramo en la jornada: el inicio real (o el principio del día si continúa). */
      sortKey: onDay?.start ?? (continued ? -Infinity : (occupiedInterval(order)?.start ?? 0)),
    });
  }
  return entries
    .sort((a, b) => a.sortKey - b.sortKey || a.entry.code.localeCompare(b.entry.code))
    .map(({ entry }) => entry);
}

/* Semana de `monday`: lunes a viernes siempre; sábado y domingo solo con órdenes. */
function spreadWeek(monday: string, today: string, orders: readonly PlanningOrder[]) {
  return weekDayKeys(monday)
    .map((date) => ({ date, isToday: date === today, items: entriesForDay(date, orders) }))
    .filter((column, index) => index < 5 || column.items.length > 0);
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "es");

/* Activos por nombre, luego inactivos con órdenes, y «Sin asignar» al final. */
function buildRows(technicians: readonly PlanningTechnician[], orders: readonly PlanningOrder[]) {
  const active = new Set(technicians.map((technician) => technician.id));
  const inactive = new Map<string, string>();
  for (const order of orders) {
    if (order.technician_id && !active.has(order.technician_id)) {
      inactive.set(order.technician_id, order.technician_name ?? "Técnico");
    }
  }
  return [
    ...[...technicians].sort(byName).map(({ id, name }) => ({ id, name, inactive: false })),
    ...[...inactive]
      .map(([id, name]) => ({ id, name, inactive: true }))
      .sort(byName),
    { id: null, name: "Sin asignar", inactive: false },
  ] satisfies PlanningRow[];
}

const hasSlots = (row: PlanningRow) => row.id !== null && !row.inactive;
const ofRow = (row: PlanningRow) => (order: PlanningOrder) => order.technician_id === row.id;

/* Vista Día: las órdenes que abarcan `date` (la consulta ya filtra por solape). */
export function buildDayPlan(
  date: string,
  today: string,
  technicians: readonly PlanningTechnician[],
  orders: readonly PlanningOrder[],
): DayPlan {
  const dayOrders = entriesForDay(date, orders);
  return {
    date,
    today,
    rows: buildRows(technicians, dayOrders).map((row) => {
      const rowOrders = dayOrders.filter(ofRow(row));
      return { row, orders: rowOrders, slots: hasSlots(row) ? freeSlots(date, rowOrders) : [] };
    }),
  };
}

/* Vista Semana: la del panel, con las órdenes de varios días en cada día que abarcan. */
export function buildWeekPlan(
  monday: string,
  today: string,
  orders: readonly PlanningOrder[],
): PlanningWeek {
  return { monday, today, days: spreadWeek(monday, today, orders) };
}

/* Vista Técnico: filas por técnico × columnas por día de la semana de `monday`. */
export function buildTechnicianPlan(
  monday: string,
  today: string,
  technicians: readonly PlanningTechnician[],
  orders: readonly PlanningOrder[],
): TechnicianPlan {
  const columns = spreadWeek(monday, today, orders);
  const weekOrders = columns.flatMap((column) => column.items);
  return {
    monday,
    today,
    days: columns.map(({ date, isToday, items }) => ({ date, isToday, count: items.length })),
    rows: buildRows(technicians, weekOrders).map((row) => ({
      row,
      cells: columns.map(({ date, items }) => {
        const cellOrders = items.filter(ofRow(row));
        return { date, orders: cellOrders, slots: hasSlots(row) ? freeSlots(date, cellOrders) : [] };
      }),
    })),
  };
}
