import { SHIFT_WINDOWS, type ShiftKind } from "@/lib/shifts/shifts";
import { zonedDateKey, zonedLocalToIso } from "@/lib/work-orders/dates";

/*
 * Huecos libres de Planificación (§6.4, F-PLAN-3): funciones puras, sin BD.
 * Desde #65 la referencia es el turno real del técnico ese día (mañana
 * 07–15, tarde 14–22, Europe/Madrid con horario de verano; `src/lib/shifts`).
 * Una orden ocupa `[scheduled_start, scheduled_end)`, o 1 h si no tiene fin,
 * recortada al turno; las que no tienen fecha no cuentan. Hueco = franja
 * libre ≥ 1 h dentro del turno. Sin turno (descanso): sin huecos.
 */

/* Eje de las vistas Día y Técnico: de la primera a la última hora de turno (7:00–22:00), los 7 días. */
export const AXIS = { startHour: 7, endHour: 22 } as const;

const HOUR_MS = 60 * 60 * 1000;
export const DEFAULT_DURATION_MS = HOUR_MS;
export const MIN_SLOT_MS = HOUR_MS;

export type Schedulable = { scheduled_start: string | null; scheduled_end: string | null };
export type Interval = { start: number; end: number };
export type Slot = { start: string; end: string };

const pad = (value: number) => String(value).padStart(2, "0");

function localBounds(date: string, start: string, end: string): Interval {
  const from = zonedLocalToIso(`${date}T${start}`);
  const to = zonedLocalToIso(`${date}T${end}`);
  return { start: new Date(from as string).getTime(), end: new Date(to as string).getTime() };
}

/* Eje 7:00–22:00 de `date` (`YYYY-MM-DD`) en ms UTC. */
export function axisBounds(date: string): Interval {
  return localBounds(date, `${pad(AXIS.startHour)}:00`, `${pad(AXIS.endHour)}:00`);
}

/* Turno de `date` en ms UTC; null si es día de descanso. */
export function shiftBounds(date: string, shift: ShiftKind | null): Interval | null {
  return shift ? localBounds(date, SHIFT_WINDOWS[shift].start, SHIFT_WINDOWS[shift].end) : null;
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
 * Ocupación de la orden en `date` dentro de `bounds` (por defecto el eje
 * 7:00–22:00; el turno para huecos y gráficos): el día de inicio desde su hora,
 * los intermedios entero y el final hasta su fin. null si no ocupa ese tramo.
 */
export function occupiedOnDay(order: Schedulable, date: string, bounds: Interval = axisBounds(date)): Interval | null {
  const interval = occupiedInterval(order);
  return interval ? clipInterval(interval, bounds) : null;
}

/* Intervalo recortado a `bounds`; null si queda fuera o vacío. */
export function clipInterval(interval: Interval, bounds: Interval): Interval | null {
  const start = Math.max(interval.start, bounds.start);
  const end = Math.min(interval.end, bounds.end);
  return end > start ? { start, end } : null;
}

/*
 * Huecos ≥ 1 h de un técnico en `date` dentro de su turno de ese día
 * (`shift`; null o sin indicar = descanso, sin huecos). Los solapes se funden
 * antes de buscar huecos.
 */
export function freeSlots(date: string, orders: readonly Schedulable[], shift: ShiftKind | null = null): Slot[] {
  const bounds = shiftBounds(date, shift);
  if (!bounds) return [];
  /* Recortar al turno de `date` cubre también las órdenes de varios días. */
  const busy = orders
    .map((order) => occupiedOnDay(order, date, bounds))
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
