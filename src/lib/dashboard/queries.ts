import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";
import {
  groupByWeekDay,
  startOfWeekKey,
  weekDayKeys,
  zonedDateKey,
  zonedMidnightToIso,
  type WeekColumn,
} from "@/lib/work-orders/dates";
import type { WorkOrderOption, WorkOrderRow } from "@/lib/work-orders/queries";

/*
 * Panel del admin (§6.4). Todas las lecturas van con la sesión y la RLS, y
 * filtradas por rango en la BD: 6 consultas en paralelo por carga.
 */

export type DashboardOrder = Pick<
  WorkOrderRow,
  "id" | "code" | "title" | "priority" | "status" | "client_name" | "technician_name"
> & { scheduled_start: string | null };

export type WeekBoardData = {
  /* Lunes de la semana mostrada (`YYYY-MM-DD`). */
  monday: string;
  today: string;
  /* Lunes a viernes siempre; sábado y domingo solo con órdenes. */
  days: WeekColumn<DashboardOrder>[];
};

export type PendingQueue = {
  total: number;
  /* Las 5 siguientes: urgentes primero, luego por fecha (sin fecha al final). */
  next: DashboardOrder[];
};

export type TechnicianLoad = { id: string; name: string; completed: number; total: number };

export type CompletedWeek = {
  total: number;
  /* Lunes → domingo de la semana actual. */
  days: { date: string; count: number; isToday: boolean }[];
};

export type DashboardData = {
  week: WeekBoardData;
  pending: PendingQueue;
  today: TechnicianLoad[];
  completed: CompletedWeek;
  /* Técnicos asignables (activos) para el diálogo «Asignar». */
  technicians: WorkOrderOption[];
};

const PENDING_LIMIT = 5;
const ORDER_COLUMNS =
  "id, code, title, priority, status, scheduled_start, client:clients!inner(name), technician:technicians(profile:profiles!inner(full_name))";

type OrderRecord = Omit<DashboardOrder, "client_name" | "technician_name"> & {
  client: { name: string };
  technician: { profile: { full_name: string } } | null;
};

function toOrder({ client, technician, ...order }: OrderRecord): DashboardOrder {
  return { ...order, client_name: client.name, technician_name: technician?.profile.full_name ?? null };
}

function fail(operation: string, error: unknown): never {
  logServerError(operation, error);
  throw new Error("No se pudo cargar el panel.");
}

/*
 * Datos del panel. `monday` = semana mostrada en «Semana»; `today` (día en
 * Europe/Madrid) fija «En curso hoy» y «Completadas de la semana» (siempre la
 * semana actual). Guard aquí además de en la página (RN-05).
 */
export async function getDashboardData(monday: string, today: string): Promise<DashboardData> {
  await requireRole("admin");
  const supabase = await createClient();
  const currentMonday = startOfWeekKey(today);

  const pendingBase = () =>
    supabase
      .from("work_orders")
      .select(ORDER_COLUMNS, { count: "exact" })
      .eq("status", "pending")
      .order("scheduled_start", { ascending: true, nullsFirst: false })
      .order("code", { ascending: true })
      .limit(PENDING_LIMIT);

  const [week, pendingUrgent, pendingRest, todayOrders, completed, technicians] =
    await Promise.all([
      supabase
        .from("work_orders")
        .select(ORDER_COLUMNS)
        .neq("status", "cancelled")
        .gte("scheduled_start", zonedMidnightToIso(monday))
        .lt("scheduled_start", zonedMidnightToIso(monday, 7))
        .order("scheduled_start", { ascending: true })
        .order("code", { ascending: true })
        .limit(1000),
      pendingBase().eq("priority", "urgent"),
      pendingBase().neq("priority", "urgent"),
      supabase
        .from("work_orders")
        .select(
          "status, technician:technicians!inner(id, is_active, profile:profiles!inner(full_name, is_active))",
        )
        .neq("status", "cancelled")
        .eq("technician.is_active", true)
        .gte("scheduled_start", zonedMidnightToIso(today))
        .lt("scheduled_start", zonedMidnightToIso(today, 1))
        .limit(1000),
      supabase
        .from("work_orders")
        .select("completed_at")
        .eq("status", "completed")
        .gte("completed_at", zonedMidnightToIso(currentMonday))
        .lt("completed_at", zonedMidnightToIso(currentMonday, 7))
        .limit(5000),
      supabase
        .from("technicians")
        .select("id, profile:profiles!inner(full_name, is_active)")
        .eq("is_active", true)
        .limit(1000),
    ]);

  if (week.error) fail("dashboard.week", week.error);
  if (pendingUrgent.error) fail("dashboard.pending", pendingUrgent.error);
  if (pendingRest.error) fail("dashboard.pending", pendingRest.error);
  if (todayOrders.error) fail("dashboard.today", todayOrders.error);
  if (completed.error) fail("dashboard.completed", completed.error);
  if (technicians.error) fail("dashboard.technicians", technicians.error);

  /* Semana: por día y hora, en la zona de la aplicación. */
  const weekOrders = week.data.map(toOrder);

  /* Pendientes: urgentes primero; ambos grupos ya vienen por fecha. */
  const pendingNext = [...pendingUrgent.data, ...pendingRest.data]
    .slice(0, PENDING_LIMIT)
    .map(toOrder);

  /* En curso hoy: técnicos activos (ficha y acceso) con órdenes hoy. */
  const loads = new Map<string, TechnicianLoad>();
  for (const { status, technician } of todayOrders.data) {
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

  /* Completadas por día de la semana actual (según `completed_at`). */
  const counts = new Map(weekDayKeys(currentMonday).map((date) => [date, 0]));
  for (const { completed_at } of completed.data) {
    const key = completed_at ? zonedDateKey(completed_at) : null;
    if (key && counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return {
    week: {
      monday,
      today,
      days: groupByWeekDay(monday, today, weekOrders, (order) => order.scheduled_start),
    },
    pending: {
      total: (pendingUrgent.count ?? 0) + (pendingRest.count ?? 0),
      next: pendingNext,
    },
    today: [...loads.values()].sort((a, b) => a.name.localeCompare(b.name, "es")),
    completed: {
      total: completed.data.length,
      days: [...counts].map(([date, count]) => ({ date, count, isToday: date === today })),
    },
    technicians: technicians.data
      .filter(({ profile }) => profile.is_active)
      .map(({ id, profile }) => ({ id, name: profile.full_name, is_active: true }))
      .sort((a, b) => a.name.localeCompare(b.name, "es")),
  };
}

