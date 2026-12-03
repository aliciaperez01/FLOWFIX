import { weekdayIndex, zonedDateKey, zonedLocalToIso } from "@/lib/work-orders/dates";

/*
 * Huecos libres de Planificación (§6.4): funciones puras, sin BD.
 * Jornada de referencia 8:00–18:00 de lunes a viernes en la zona de la
 * aplicación (Europe/Madrid, con horario de verano). Una orden ocupa
 * `[scheduled_start, scheduled_end)`, o 1 h si no tiene fin, recortada a la
 * jornada; las que no tienen fecha no cuentan. Hueco = franja libre ≥ 1 h.
 */

export const WORKDAY = {
  startHour: 8,
  endHour: 18,
  /* 0 = lunes … 4 = viernes (`weekdayIndex`). */
  weekdays: [0, 1, 2, 3, 4],
} as const;

const HOUR_MS = 60 * 60 * 1000;
export const DEFAULT_DURATION_MS = HOUR_MS;
export const MIN_SLOT_MS = HOUR_MS;

export type Schedulable = { scheduled_start: string | null; scheduled_end: string | null };
export type Interval = { start: number; end: number };
export type Slot = { start: string; end: string };

const pad = (value: number) => String(value).padStart(2, "0");

export function isWorkday(date: string): boolean {
  return (WORKDAY.weekdays as readonly number[]).includes(weekdayIndex(date));
}

/* Jornada de `date` (`YYYY-MM-DD`) en ms UTC, aunque no sea laborable (eje de la vista Día). */
export function workdayBounds(date: string): Interval {
  const start = zonedLocalToIso(`${date}T${pad(WORKDAY.startHour)}:00`);
  const end = zonedLocalToIso(`${date}T${pad(WORKDAY.endHour)}:00`);
  return { start: new Date(start as string).getTime(), end: new Date(end as string).getTime() };
}

/* Intervalo que ocupa la orden (sin recortar). null si no tiene fecha válida. */
export function occupiedInterval(order: Schedulable): Interval | null {
  if (!order.scheduled_start) return null;
  const start = new Date(order.scheduled_start).getTime();
  if (Number.isNaN(start)) return null;
  const end = order.scheduled_end ? new Date(order.scheduled_end).getTime() : Number.NaN;
  return { start, end: Number.isNaN(end) || end <= start ? start + DEFAULT_DURATION_MS : end };
}

/*
 * Días (`YYYY-MM-DD`, zona de la aplicación) que abarca la orden: del día de
 * inicio al del último instante ocupado (el fin es exclusivo). null sin fecha.
 */
export function orderDaySpan(order: Schedulable): { first: string; last: string } | null {
  const interval = occupiedInterval(order);
  if (!interval) return null;
  const first = zonedDateKey(interval.start);
  const last = zonedDateKey(interval.end - 1);
  return first && last ? { first, last } : null;
}

/*
 * Ocupación de la orden en `date` dentro de la jornada: el día de inicio desde
 * su hora hasta el fin de jornada, los intermedios la jornada entera y el día
 * final desde el inicio de jornada hasta el fin. null si no ocupa la jornada.
 */
export function occupiedOnDay(order: Schedulable, date: string): Interval | null {
  const interval = occupiedInterval(order);
  return interval ? clipInterval(interval, workdayBounds(date)) : null;
}

/* Intervalo recortado a `bounds`; null si queda fuera o vacío. */
export function clipInterval(interval: Interval, bounds: Interval): Interval | null {
  const start = Math.max(interval.start, bounds.start);
  const end = Math.min(interval.end, bounds.end);
  return end > start ? { start, end } : null;
}

/*
 * Huecos ≥ 1 h de un técnico en `date`. Fines de semana: ninguno (fuera de
 * la jornada de referencia). Los solapes se funden antes de buscar huecos.
 */
export function freeSlots(date: string, orders: readonly Schedulable[]): Slot[] {
  if (!isWorkday(date)) return [];
  const bounds = workdayBounds(date);
  /* Recortar a la jornada de `date` cubre también las órdenes de varios días. */
  const busy = orders
    .map((order) => occupiedOnDay(order, date))
    .filter((interval): interval is Interval => interval !== null)
    .sort((a, b) => a.start - b.start);

  const slots: Slot[] = [];
  let cursor = bounds.start;
  const push = (end: number) => {
    if (end - cursor >= MIN_SLOT_MS) {
      slots.push({ start: new Date(cursor).toISOString(), end: new Date(end).toISOString() });
    }
  };
  for (const interval of busy) {
    if (interval.start > cursor) push(interval.start);
    cursor = Math.max(cursor, interval.end);
  }
  push(bounds.end);
  return slots;
}

/*
 * Carriles para pintar órdenes solapadas en la vista Día: cada orden va al
 * primer carril libre (orden por inicio). Devuelve el carril de cada elemento,
 * en el mismo orden de entrada, y el número de carriles.
 */
export function assignLanes(intervals: readonly Interval[]): { lanes: number[]; count: number } {
  const order = intervals.map((_, index) => index).sort((a, b) => intervals[a].start - intervals[b].start);
  const laneEnds: number[] = [];
  const lanes = new Array<number>(intervals.length).fill(0);
  for (const index of order) {
    const { start, end } = intervals[index];
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = end;
    lanes[index] = lane;
  }
  return { lanes, count: Math.max(1, laneEnds.length) };
}
