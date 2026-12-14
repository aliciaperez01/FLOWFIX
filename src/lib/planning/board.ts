import type { DashboardOrder } from "@/lib/dashboard/queries";
import { shiftOn, type ShiftException, type ShiftKind, type WeekShift } from "@/lib/shifts/shifts";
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

/* Técnico activo con su ficha y sus turnos (semana tipo + excepciones del rango, #65). */
export type PlanningTechnician = {
  id: string;
  name: string;
  phone?: string | null;
  specialty?: string | null;
  week?: readonly WeekShift[];
  exceptions?: readonly ShiftException[];
};

/*
 * Estado del técnico en el día de referencia (#65): «Trabajando» si ese día
 * tiene órdenes (si es hoy: una en curso o programada en este momento),
 * «Disponible» si tiene turno y no está trabajando, «Descanso» si no tiene turno.
 */
export const TECHNICIAN_STATES = ["working", "available", "rest"] as const;
export type TechnicianState = (typeof TECHNICIAN_STATES)[number];

/* Técnicos visibles con la lista plegada de las vistas Día y Técnico. */
export const COLLAPSED_ROWS = 6;

export function parseStateParam(value: string | string[] | undefined): TechnicianState | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return TECHNICIAN_STATES.includes(raw as TechnicianState) ? (raw as TechnicianState) : null;
}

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
export type PlanningRow = {
  id: string | null;
  name: string;
  inactive: boolean;
  phone: string | null;
  specialty: string | null;
  /* Solo técnicos activos; null en «Sin asignar» e inactivos. */
  state: TechnicianState | null;
};

/* `shift`: turno del técnico ese día (null = descanso, «Sin asignar» o inactivo). */
export type DayRow = { row: PlanningRow; orders: PlanningEntry[]; slots: Slot[]; shift: ShiftKind | null };
export type DayPlan = { date: string; today: string; rows: DayRow[] };

export type TechnicianCell = { date: string; orders: PlanningEntry[]; slots: Slot[]; shift: ShiftKind | null };
export type TechnicianRow = { row: PlanningRow; cells: TechnicianCell[] };
export type TechnicianPlan = {
  monday: string;
  today: string;
  /* Día del estado de cada técnico: hoy si cae en la semana; si no, el lunes. */
  reference: string;
  /* Los 7 días (lunes a domingo) siempre (#65). */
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

/* Semana de `monday`: los 7 días siempre (#65, turnos de lunes a domingo). */
function spreadWeek(monday: string, today: string, orders: readonly PlanningOrder[]) {
  return weekDayKeys(monday).map((date) => ({ date, isToday: date === today, items: entriesForDay(date, orders) }));
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "es");
const STATE_RANK: Record<TechnicianState, number> = { working: 0, available: 1, rest: 2 };

/* Turno de un técnico en `date` (semana tipo + excepciones). */
export function technicianShiftOn(technician: PlanningTechnician, date: string): ShiftKind | null {
  return shiftOn(date, technician.week ?? [], technician.exceptions ?? []);
}

/*
 * Estado en `reference` con sus entradas de ese día (`entries`). Si es hoy,
 * trabaja si tiene una en curso o una asignada cuyo intervalo contiene `now`.
 */
export function technicianState(
  technician: PlanningTechnician,
  reference: string,
  today: string,
  entries: readonly PlanningEntry[],
  now: number,
): TechnicianState {
  const own = entries.filter((order) => order.technician_id === technician.id && order.status !== "cancelled");
  const working =
    reference === today
      ? own.some((order) => {
          if (order.status === "in_progress") return true;
          if (order.status !== "assigned") return false;
          const interval = occupiedInterval(order);
          return interval !== null && interval.start <= now && now < interval.end;
        })
      : own.length > 0;
  if (working) return "working";
  return technicianShiftOn(technician, reference) ? "available" : "rest";
}

/*
 * Activos por estado (Trabajando, Disponible, Descanso) y nombre; luego
 * inactivos con órdenes y «Sin asignar» al final. El estado se calcula en
 * `reference` con `referenceEntries` (las órdenes de ese día).
 */
function buildRows(
  technicians: readonly PlanningTechnician[],
  orders: readonly PlanningOrder[],
  reference: string,
  today: string,
  referenceEntries: readonly PlanningEntry[],
  now: number,
) {
  const active = new Set(technicians.map((technician) => technician.id));
  const inactive = new Map<string, string>();
  for (const order of orders) {
    if (order.technician_id && !active.has(order.technician_id)) {
      inactive.set(order.technician_id, order.technician_name ?? "Técnico");
    }
  }
  const activeRows: PlanningRow[] = technicians
    .map((technician) => ({
      id: technician.id,
      name: technician.name,
      inactive: false,
      phone: technician.phone ?? null,
      specialty: technician.specialty ?? null,
      state: technicianState(technician, reference, today, referenceEntries, now),
    }))
    .sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state] || byName(a, b));
  const none = { phone: null, specialty: null, state: null };
  return [
    ...activeRows,
    ...[...inactive].map(([id, name]) => ({ id, name, inactive: true, ...none })).sort(byName),
    { id: null, name: "Sin asignar", inactive: false, ...none },
  ] satisfies PlanningRow[];
}

/*
 * Filas visibles con el filtro de estado (#65): técnicos activos filtrados,
 * inactivos con órdenes (solo en «Todos») y «Sin asignar» (siempre visible).
 * Plegado: como máximo 6 filas de técnico visibles en total; los inactivos
 * (órdenes por reasignar) tienen prioridad, así que se ven los primeros
 * `activeLimit` activos (6 − inactivos visibles) y hasta 6 inactivos. Así la
 * altura no crece con datos de técnicos dados de baja.
 */
export function filterRows<T extends { row: PlanningRow }>(rows: readonly T[], state: TechnicianState | null) {
  const technicians = rows.filter(({ row }) => row.state !== null && (state === null || row.state === state));
  const inactive = state === null ? rows.filter(({ row }) => row.inactive) : [];
  const unassigned = rows.filter(({ row }) => row.id === null);
  const activeLimit = COLLAPSED_ROWS - Math.min(inactive.length, COLLAPSED_ROWS);
  return { technicians, inactive, unassigned, activeLimit, total: technicians.length + inactive.length };
}

const ofRow = (row: PlanningRow) => (order: PlanningOrder) => order.technician_id === row.id;

/* Turno de la fila en `date` (solo técnicos activos). */
function rowShift(row: PlanningRow, byId: Map<string, PlanningTechnician>, date: string): ShiftKind | null {
  const technician = row.id !== null && !row.inactive ? byId.get(row.id) : undefined;
  return technician ? technicianShiftOn(technician, date) : null;
}

/* Vista Día: las órdenes que abarcan `date` (la consulta ya filtra por solape). */
export function buildDayPlan(
  date: string,
  today: string,
  technicians: readonly PlanningTechnician[],
  orders: readonly PlanningOrder[],
  now: number = Date.now(),
): DayPlan {
  const dayOrders = entriesForDay(date, orders);
  const byId = new Map(technicians.map((technician) => [technician.id, technician]));
  return {
    date,
    today,
    rows: buildRows(technicians, dayOrders, date, today, dayOrders, now).map((row) => {
      const rowOrders = dayOrders.filter(ofRow(row));
      const shift = rowShift(row, byId, date);
      return { row, orders: rowOrders, shift, slots: freeSlots(date, rowOrders, shift) };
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
  now: number = Date.now(),
): TechnicianPlan {
  const columns = spreadWeek(monday, today, orders);
  const weekOrders = columns.flatMap((column) => column.items);
  const reference = columns.some((column) => column.isToday) ? today : monday;
  const referenceEntries = columns.find((column) => column.date === reference)?.items ?? [];
  const byId = new Map(technicians.map((technician) => [technician.id, technician]));
  return {
    monday,
    today,
    reference,
    days: columns.map(({ date, isToday, items }) => ({ date, isToday, count: items.length })),
    rows: buildRows(technicians, weekOrders, reference, today, referenceEntries, now).map((row) => ({
      row,
      cells: columns.map(({ date, items }) => {
        const cellOrders = items.filter(ofRow(row));
        const shift = rowShift(row, byId, date);
        return { date, orders: cellOrders, shift, slots: freeSlots(date, cellOrders, shift) };
      }),
    })),
  };
}
