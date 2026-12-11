import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import { entriesForDay, type PlanningEntry } from "@/lib/planning/board";
import { getPlanningSource } from "@/lib/planning/queries";
import { createClient } from "@/lib/supabase/server";
import {
  addDaysToKey,
  addMonthsToKey,
  formatDayLong,
  formatDayMonth,
  formatDayShort,
  formatMonth,
  formatMonthShort,
  formatWeekRange,
  groupByWeekDay,
  monthOfKey,
  startOfWeekKey,
  weekDayKeys,
  zonedDateKey,
  zonedMidnightToIso,
  type WeekColumn,
} from "@/lib/work-orders/dates";
import type { WorkOrderOption, WorkOrderRow } from "@/lib/work-orders/queries";
import { WORK_ORDER_TYPES, type WorkOrderType } from "@/types/work-order";

/*
 * Panel del admin (§6.4). Todas las lecturas van con la sesión y la RLS, y
 * filtradas por rango en la BD: resumen (6 consultas en paralelo) y calendario.
 */

export type DashboardOrder = Pick<
  WorkOrderRow,
  "id" | "code" | "title" | "priority" | "status" | "client_name" | "technician_name"
> & { scheduled_start: string | null; scheduled_end: string | null };

export type WeekBoardData = {
  /* Lunes de la semana mostrada (`YYYY-MM-DD`). */
  monday: string;
  today: string;
  /* Los 7 días (lunes → domingo). */
  days: WeekColumn<DashboardOrder>[];
};

export type PendingQueue = {
  total: number;
  /* Las 5 siguientes: urgentes primero, luego por fecha (sin fecha al final). */
  next: (DashboardOrder & { description: string | null })[];
};

/* Órdenes en curso ahora (`in_progress`), por hora de inicio (#41). */
export type InProgressList = { total: number; orders: DashboardOrder[] };

export type TechnicianLoad = { id: string; name: string; completed: number; total: number };

export type CompletedWeek = {
  total: number;
  /* Lunes → domingo de la semana actual. */
  days: { date: string; count: number; isToday: boolean }[];
};

export type DashboardSummary = Omit<DashboardData, "week" | "today" | "completed">;

export type DashboardData = {
  week: WeekBoardData;
  pending: PendingQueue;
  today: TechnicianLoad[];
  inProgress: InProgressList;
  completed: CompletedWeek;
  /* Técnicos asignables (activos) para el diálogo «Asignar». */
  technicians: WorkOrderOption[];
};

const PENDING_LIMIT = 5;
const ORDER_COLUMNS =
  "id, code, title, priority, status, scheduled_start, scheduled_end, client:clients!inner(name), technician:technicians(profile:profiles!inner(full_name))";

type OrderRecord = Omit<DashboardOrder, "client_name" | "technician_name"> & {
  client: { name: string };
  technician: { profile: { full_name: string } } | null;
};

function toOrder<T extends OrderRecord>({ client, technician, ...order }: T) {
  return { ...order, client_name: client.name, technician_name: technician?.profile.full_name ?? null };
}

/* El panel muestra 6 y despliega el resto (#41). */
const IN_PROGRESS_LIMIT = 100;

function fail(operation: string, error: unknown): never {
  logServerError(operation, error);
  throw new Error("No se pudo cargar el panel.");
}

/*
 * Datos del panel. `monday` = semana mostrada en «Semana»; `today` (día en
 * Europe/Madrid) fija la carga de hoy y las completadas de la semana actual
 * (compatibilidad: el panel ya no las muestra). Guard aquí además de en la página (RN-05).
 */
export async function getDashboardData(monday: string, today: string): Promise<DashboardData> {
  const [summary, week, loads, completed] = await Promise.all([
    getDashboardSummary(today),
    getWeekBoard(monday, today),
    getTodayLoads(today),
    getCompletedWeek(today),
  ]);
  return { ...summary, week, today: loads, completed };
}

/*
 * Completadas por día de la semana actual (según `completed_at`). El panel ya
 * no la muestra (#41: «Programadas · semana»); se conserva en `getDashboardData`.
 */
async function getCompletedWeek(today: string): Promise<CompletedWeek> {
  await requireRole("admin");
  const supabase = await createClient();
  const currentMonday = startOfWeekKey(today);
  const { data, error } = await supabase
    .from("work_orders")
    .select("completed_at")
    .eq("status", "completed")
    .gte("completed_at", zonedMidnightToIso(currentMonday))
    .lt("completed_at", zonedMidnightToIso(currentMonday, 7))
    .limit(5000);
  if (error) fail("dashboard.completed", error);

  const counts = new Map(weekDayKeys(currentMonday).map((date) => [date, 0]));
  for (const { completed_at } of data) {
    const key = completed_at ? zonedDateKey(completed_at) : null;
    if (key && counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return {
    total: data.length,
    days: [...counts].map(([date, count]) => ({ date, count, isToday: date === today })),
  };
}

/*
 * Carga de hoy por técnico activo (ficha y acceso). El panel ya no la muestra
 * (#41: «En curso ahora»); se conserva solo en `getDashboardData`.
 */
async function getTodayLoads(today: string): Promise<TechnicianLoad[]> {
  await requireRole("admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_orders")
    .select(
      "status, technician:technicians!inner(id, is_active, profile:profiles!inner(full_name, is_active))",
    )
    .neq("status", "cancelled")
    .eq("technician.is_active", true)
    .gte("scheduled_start", zonedMidnightToIso(today))
    .lt("scheduled_start", zonedMidnightToIso(today, 1))
    .limit(1000);
  if (error) fail("dashboard.today", error);

  const loads = new Map<string, TechnicianLoad>();
  for (const { status, technician } of data) {
    if (!technician.profile.is_active) continue;
    const load = loads.get(technician.id) ?? {
      id: technician.id,
      name: technician.profile.full_name,
      completed: 0,
      total: 0,
    };
    load.total += 1;
    if (status === "completed") load.completed += 1;
    loads.set(technician.id, load);
  }
  return [...loads.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
}

/* Órdenes no canceladas con inicio en [from, to) (zona de la aplicación), por hora. */
async function listCalendarOrders(from: string, to: string, operation: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_orders")
    .select(ORDER_COLUMNS)
    .neq("status", "cancelled")
    .gte("scheduled_start", from)
    .lt("scheduled_start", to)
    .order("scheduled_start", { ascending: true })
    .order("code", { ascending: true })
    .limit(2000);
  if (error) fail(operation, error);
  return data.map(toOrder);
}

/* Semana del panel (#41): los 7 días de la semana de `monday`. */
export async function getWeekBoard(monday: string, today: string): Promise<WeekBoardData> {
  await requireRole("admin");
  const orders = await listCalendarOrders(
    zonedMidnightToIso(monday),
    zonedMidnightToIso(monday, 7),
    "dashboard.week",
  );
  return {
    monday,
    today,
    days: groupByWeekDay(monday, today, orders, (order) => order.scheduled_start, true),
  };
}

/*
 * Técnicos en jornada hoy (§6.4, #51): una fila por técnico activo con sus
 * órdenes de `today` (Europe/Madrid, por solape con el día, como
 * Planificación: reutiliza su lectura y su reparto). Estado: «En curso» si
 * tiene en curso una orden de hoy (o de varios días que abarca hoy);
 * «Asignada» si tiene órdenes hoy y aún no ha iniciado ninguna; «Libre» si
 * no tiene. Guard en `getPlanningSource` (RN-05).
 */
export type TechnicianDayState = "in_progress" | "assigned" | "free";

export type TechnicianDay = {
  id: string;
  name: string;
  state: TechnicianDayState;
  orders: PlanningEntry[];
};

export async function getTechniciansToday(today: string): Promise<TechnicianDay[]> {
  await requireRole("admin");
  const { orders, technicians } = await getPlanningSource(today, 1);
  const entries = entriesForDay(today, orders);
  return technicians
    .map(({ id, name }) => {
      const own = entries.filter((order) => order.technician_id === id);
      const state: TechnicianDayState = own.some((order) => order.status === "in_progress")
        ? "in_progress"
        : own.length > 0
          ? "assigned"
          : "free";
      return { id, name, state, orders: own };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
}

/* Indicadores, pendientes y técnicos asignables (todo salvo el calendario). */
/* `today` ya no se usa (#41); se mantiene la firma para quienes la llaman. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function getDashboardSummary(today?: string): Promise<DashboardSummary> {
  await requireRole("admin");
  const supabase = await createClient();

  const pendingBase = () =>
    supabase
      .from("work_orders")
      .select(`${ORDER_COLUMNS}, description`, { count: "exact" })
      .eq("status", "pending")
      .order("scheduled_start", { ascending: true, nullsFirst: false })
      .order("code", { ascending: true })
      .limit(PENDING_LIMIT);

  const [pendingUrgent, pendingRest, technicians, inProgress] = await Promise.all([
    pendingBase().eq("priority", "urgent"),
    pendingBase().neq("priority", "urgent"),
    supabase
      .from("technicians")
      .select("id, profile:profiles!inner(full_name, is_active)")
      .eq("is_active", true)
      .limit(1000),
    supabase
      .from("work_orders")
      .select(ORDER_COLUMNS, { count: "exact" })
      .eq("status", "in_progress")
      .order("scheduled_start", { ascending: true, nullsFirst: false })
      .order("code", { ascending: true })
      .limit(IN_PROGRESS_LIMIT),
  ]);

  if (pendingUrgent.error) fail("dashboard.pending", pendingUrgent.error);
  if (pendingRest.error) fail("dashboard.pending", pendingRest.error);
  if (technicians.error) fail("dashboard.technicians", technicians.error);
  if (inProgress.error) fail("dashboard.in_progress", inProgress.error);

  /* Pendientes: urgentes primero; ambos grupos ya vienen por fecha. */
  const pendingNext = [...pendingUrgent.data, ...pendingRest.data]
    .slice(0, PENDING_LIMIT)
    .map(toOrder);

  return {
    pending: {
      total: (pendingUrgent.count ?? 0) + (pendingRest.count ?? 0),
      next: pendingNext,
    },
    inProgress: { total: inProgress.count ?? inProgress.data.length, orders: inProgress.data.map(toOrder) },
    technicians: technicians.data
      .filter(({ profile }) => profile.is_active)
      .map(({ id, profile }) => ({ id, name: profile.full_name, is_active: true }))
      .sort((a, b) => a.name.localeCompare(b.name, "es")),
  };
}

/* ------------------------------------------------------------------ */
/* Gráfico programadas / completadas (#41)                             */
/* ------------------------------------------------------------------ */

export type ChartRange = "day" | "week" | "month";
const CHART_RANGES: readonly ChartRange[] = ["day", "week", "month"];

/* `?chart=day|week|month`; por defecto, Día. */
export function parseChartParam(value: string | string[] | undefined): ChartRange {
  const raw = Array.isArray(value) ? value[0] : value;
  return CHART_RANGES.includes(raw as ChartRange) ? (raw as ChartRange) : "day";
}

export type ChartPeriod = {
  key: string;
  /* Etiqueta corta del eje y la larga para lectores de pantalla. */
  label: string;
  longLabel: string;
  scheduled: number;
  completed: number;
  isCurrent: boolean;
};

export type CompletionChart = { range: ChartRange; periods: ChartPeriod[] };

type Bucket = Omit<ChartPeriod, "scheduled" | "completed"> & { start: string; end: string };

function chartBuckets(range: ChartRange, today: string): Bucket[] {
  const monday = startOfWeekKey(today);
  if (range === "day") {
    return weekDayKeys(monday)
      .slice(0, 5)
      .map((date) => ({
        key: date,
        start: date,
        end: addDaysToKey(date, 1),
        label: formatDayShort(date),
        longLabel: formatDayLong(date),
        isCurrent: date === today,
      }));
  }
  if (range === "week") {
    return Array.from({ length: 8 }, (_, index) => {
      const start = addDaysToKey(monday, (index - 7) * 7);
      return {
        key: start,
        start,
        end: addDaysToKey(start, 7),
        label: formatDayMonth(start),
        longLabel: formatWeekRange(start),
        isCurrent: start === monday,
      };
    });
  }
  const current = monthOfKey(today);
  return Array.from({ length: 6 }, (_, index) => {
    const month = addMonthsToKey(current, index - 5);
    return {
      key: month,
      start: `${month}-01`,
      end: `${addMonthsToKey(month, 1)}-01`,
      label: formatMonthShort(month),
      longLabel: formatMonth(month),
      isCurrent: month === current,
    };
  });
}

/*
 * Programadas frente a completadas (#41), en Europe/Madrid: Día = lunes a
 * viernes de esta semana; Semana = últimas 8; Mes = últimos 6. Programadas por
 * `scheduled_start` (sin canceladas); completadas por `completed_at`.
 */
/* Rango completo del gráfico en ISO UTC: del inicio del primer periodo al fin del último. */
function chartBounds(buckets: Bucket[]): { from: string; to: string } {
  return {
    from: zonedMidnightToIso(buckets[0].start),
    to: zonedMidnightToIso(buckets[buckets.length - 1].end),
  };
}

export async function getCompletionChart(range: ChartRange, today: string): Promise<CompletionChart> {
  await requireRole("admin");
  const buckets = chartBuckets(range, today);
  const { from, to } = chartBounds(buckets);
  const supabase = await createClient();

  const [scheduled, completed] = await Promise.all([
    supabase
      .from("work_orders")
      .select("scheduled_start")
      .neq("status", "cancelled")
      .gte("scheduled_start", from)
      .lt("scheduled_start", to)
      .limit(10000),
    supabase
      .from("work_orders")
      .select("completed_at")
      .eq("status", "completed")
      .gte("completed_at", from)
      .lt("completed_at", to)
      .limit(10000),
  ]);
  if (scheduled.error) fail("dashboard.chart_scheduled", scheduled.error);
  if (completed.error) fail("dashboard.chart_completed", completed.error);

  const periods = buckets.map(({ start, end, ...period }) => ({ ...period, start, end, scheduled: 0, completed: 0 }));
  const find = (iso: string | null) => {
    const key = iso ? zonedDateKey(iso) : null;
    return key ? periods.find((period) => key >= period.start && key < period.end) : undefined;
  };
  for (const { scheduled_start } of scheduled.data) {
    const period = find(scheduled_start);
    if (period) period.scheduled += 1;
  }
  for (const { completed_at } of completed.data) {
    const period = find(completed_at);
    if (period) period.completed += 1;
  }

  return {
    range,
    periods: periods.map((period) => ({
      key: period.key,
      label: period.label,
      longLabel: period.longLabel,
      scheduled: period.scheduled,
      completed: period.completed,
      isCurrent: period.isCurrent,
    })),
  };
}
/* ------------------------------------------------------------------ */
/* Órdenes por tipo (#53)                                              */
/* ------------------------------------------------------------------ */

export type TypeSlice = { type: WorkOrderType; count: number };
export type OrdersByType = { range: ChartRange; total: number; slices: TypeSlice[] };

/*
 * Reparto por tipo de las órdenes no canceladas del periodo de `?chart`, con
 * el mismo rango y criterio que «Programadas» en getCompletionChart
 * (`scheduled_start` en Europe/Madrid). Todos los tipos, en el orden del enum.
 */
export async function getOrdersByType(range: ChartRange, today: string): Promise<OrdersByType> {
  await requireRole("admin");
  const { from, to } = chartBounds(chartBuckets(range, today));
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("work_orders")
    .select("type")
    .neq("status", "cancelled")
    .gte("scheduled_start", from)
    .lt("scheduled_start", to)
    .limit(10000);
  if (error) fail("dashboard.orders_by_type", error);

  const counts = new Map<WorkOrderType, number>();
  for (const { type } of data) counts.set(type, (counts.get(type) ?? 0) + 1);
  return {
    range,
    total: data.length,
    slices: WORK_ORDER_TYPES.map((type) => ({ type, count: counts.get(type) ?? 0 })),
  };
}

