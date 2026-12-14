import {
  COLLAPSED_ROWS,
  filterRows,
  type DayPlan,
  type PlanningEntry,
  type TechnicianPlan,
  type TechnicianState,
} from "@/lib/planning/board";
import { occupiedOnDay, shiftBounds, type Interval } from "@/lib/planning/slots";
import type { ShiftKind } from "@/lib/shifts/shifts";

/*
 * Gráficos de Planificación (#42, F-PLAN-2, §6.4): funciones puras que
 * resumen los planes ya construidos (mismos datos y reglas que el calendario:
 * órdenes de varios días en cada día que abarcan, 1 h si no tienen fin, sin
 * canceladas). Desde #65, los 7 días y la referencia es el turno de cada técnico.
 */

/* Estados apilados en la carga (las pendientes no tienen técnico: van aparte). */
export const WORKLOAD_STATUSES = ["assigned", "in_progress", "completed"] as const;
export type WorkloadStatus = (typeof WORKLOAD_STATUSES)[number];

export type WorkloadBar = {
  key: string;
  label: string;
  isToday: boolean;
  inactive: boolean;
  counts: Record<WorkloadStatus, number>;
  total: number;
  /* Vista Día (#64): la columna se oculta con la lista plegada (mismo plegado que las filas). */
  collapsed?: boolean;
};

export type WorkloadChart = {
  by: "technician" | "day";
  bars: WorkloadBar[];
  /* Órdenes de las columnas (suma de `total`). */
  total: number;
  /* Pendientes de asignar del rango (no van en ninguna columna). */
  pending: number;
  /* Órdenes fuera de las columnas. Desde #65 las columnas son los 7 días: siempre 0. */
  weekend: number;
};

const emptyCounts = (): Record<WorkloadStatus, number> => ({ assigned: 0, in_progress: 0, completed: 0 });

function countStatuses(orders: readonly PlanningEntry[]) {
  const counts = emptyCounts();
  let pending = 0;
  for (const order of orders) {
    if (order.status === "pending") pending += 1;
    else if (order.status !== "cancelled") counts[order.status] += 1;
  }
  return { counts, pending, total: counts.assigned + counts.in_progress + counts.completed };
}

/*
 * Vista Día: una columna por técnico (activos e inactivos con órdenes). Desde #64
 * sigue el filtro `?status=` (`state`), el orden y el plegado a 6 de las filas del
 * calendario (`filterRows`): activos primero, luego inactivos (solo con «Todos»).
 */
export function dayWorkload(plan: DayPlan, state: TechnicianState | null = null): WorkloadChart {
  const pending = plan.rows.reduce((acc, { orders }) => acc + countStatuses(orders).pending, 0);
  const { technicians, inactive, activeLimit } = filterRows(plan.rows, state);
  const bar = ({ row, orders }: DayPlan["rows"][number], collapsed: boolean): WorkloadBar => {
    const { counts, total } = countStatuses(orders);
    return { key: row.id ?? "", label: row.name, isToday: false, inactive: row.inactive, counts, total, collapsed };
  };
  const bars = [
    ...technicians.map((row, index) => bar(row, index >= activeLimit)),
    ...inactive.map((row, index) => bar(row, index >= COLLAPSED_ROWS)),
  ];
  return { by: "technician", bars, total: sum(bars), pending, weekend: 0 };
}

/* Vistas Semana y Técnico: una columna por día, de lunes a domingo. */
export function weekWorkload(plan: TechnicianPlan): WorkloadChart {
  let pending = 0;
  const bars: WorkloadBar[] = [];
  plan.days.forEach((day, index) => {
    const orders = plan.rows.flatMap((row) => row.cells[index].orders);
    const { counts, pending: dayPending, total } = countStatuses(orders);
    pending += dayPending;
    bars.push({ key: day.date, label: day.date, isToday: day.isToday, inactive: false, counts, total });
  });
  return { by: "day", bars, total: sum(bars), pending, weekend: 0 };
}

const sum = (bars: readonly WorkloadBar[]) => bars.reduce((acc, bar) => acc + bar.total, 0);

/* Une intervalos solapados (entrada sin ordenar). */
export function mergeIntervals(intervals: readonly Interval[]): Interval[] {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const interval of sorted) {
    const last = merged.at(-1);
    if (last && interval.start <= last.end) last.end = Math.max(last.end, interval.end);
    else merged.push({ ...interval });
  }
  return merged;
}

const MINUTE_MS = 60 * 1000;

/* Ocupación de un técnico en su turno de `date`: tramos fundidos y minutos. null si descansa. */
export function busyOnDay(date: string, orders: readonly PlanningEntry[], shift: ShiftKind | null) {
  const bounds = shiftBounds(date, shift);
  if (!bounds) return null;
  const busy = mergeIntervals(
    orders
      .map((order) => occupiedOnDay(order, date, bounds))
      .filter((interval): interval is Interval => interval !== null),
  );
  const shiftMinutes = Math.round((bounds.end - bounds.start) / MINUTE_MS);
  const busyMinutes = Math.round(busy.reduce((acc, { start, end }) => acc + end - start, 0) / MINUTE_MS);
  return { bounds, busy, shiftMinutes, busyMinutes };
}

/* Tramo ocupado como fracciones del turno (0–1), para pintar la franja. */
export type Segment = { from: number; to: number };

export type DayAvailabilityRow = {
  id: string;
  name: string;
  shift: ShiftKind;
  busy: Segment[];
  busyMinutes: number;
  freeMinutes: number;
};

export type DayAvailability = {
  date: string;
  /* Técnicos activos con turno ese día. */
  rows: DayAvailabilityRow[];
  /* Técnicos activos sin turno ese día (descanso): libres de turno. */
  rest: { id: string; name: string }[];
  /* Todos los técnicos activos en el orden de las filas del plan, con su estado (filtro y plegado, #65). */
  order: { id: string; state: TechnicianState }[];
};

/* Vista Día: franja del turno de cada técnico activo con ocupado/libre; los que descansan, aparte. */
export function dayAvailability(plan: DayPlan): DayAvailability {
  const rows: DayAvailabilityRow[] = [];
  const rest: { id: string; name: string }[] = [];
  const order: { id: string; state: TechnicianState }[] = [];
  for (const { row, orders, shift } of plan.rows) {
    if (row.id === null || row.inactive || row.state === null) continue;
    order.push({ id: row.id, state: row.state });
    const day = shift ? busyOnDay(plan.date, orders, shift) : null;
    if (!shift || !day) {
      rest.push({ id: row.id, name: row.name });
      continue;
    }
    const length = day.bounds.end - day.bounds.start;
    rows.push({
      id: row.id,
      name: row.name,
      shift,
      busy: day.busy.map(({ start, end }) => ({
        from: (start - day.bounds.start) / length,
        to: (end - day.bounds.start) / length,
      })),
      busyMinutes: day.busyMinutes,
      freeMinutes: day.shiftMinutes - day.busyMinutes,
    });
  }
  return { date: plan.date, rows, rest, order };
}

/* `percent` = ocupado / horas de turno; null si ese día descansa. */
export type WeekAvailabilityCell = { date: string; busyMinutes: number; percent: number | null };
/* `state`: estado del técnico en el día de referencia (filtro y plegado, #65). */
export type WeekAvailabilityRow = { id: string; name: string; state: TechnicianState; cells: WeekAvailabilityCell[] };
export type WeekAvailability = {
  days: { date: string; isToday: boolean }[];
  rows: WeekAvailabilityRow[];
};

/* Vistas Semana y Técnico: rejilla técnico activo × día (lun–dom) con el % ocupado del turno. */
export function weekAvailability(plan: TechnicianPlan): WeekAvailability {
  const columns = plan.days.map((day, index) => ({ ...day, index }));
  return {
    days: columns.map(({ date, isToday }) => ({ date, isToday })),
    rows: plan.rows
      .filter(({ row }) => row.id !== null && !row.inactive && row.state !== null)
      .map(({ row, cells }) => ({
        id: row.id as string,
        name: row.name,
        state: row.state as TechnicianState,
        cells: columns.map(({ date, index }) => {
          const day = busyOnDay(date, cells[index].orders, cells[index].shift);
          return day
            ? { date, busyMinutes: day.busyMinutes, percent: Math.round((day.busyMinutes / day.shiftMinutes) * 100) }
            : { date, busyMinutes: 0, percent: null };
        }),
      })),
  };
}

/* «7 h», «6 h 30 min», «45 min». */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return rest === 0 ? "0 h" : `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
