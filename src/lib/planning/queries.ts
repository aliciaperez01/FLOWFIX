import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import type { PlanningOrder, PlanningTechnician } from "@/lib/planning/board";
import { DEFAULT_DURATION_MS } from "@/lib/planning/slots";
import { createClient } from "@/lib/supabase/server";
import type { ShiftException, Weekday, WeekShift } from "@/lib/shifts/shifts";
import { addDaysToKey, zonedMidnightToIso } from "@/lib/work-orders/dates";

/*
 * Lecturas de Planificación (§6.4), con la sesión y la RLS. Las órdenes se
 * filtran en la BD por solape con el rango [from, from + days) en
 * Europe/Madrid: empiezan antes del fin del rango y terminan después de su
 * inicio (sin fin cuentan como 1 h, `DEFAULT_DURATION_MS`). Así las órdenes
 * de varios días aparecen en cada día que abarcan. Sin canceladas ni órdenes
 * sin fecha. Guard aquí además de en la página (RN-05).
 */

const ORDER_COLUMNS =
  "id, code, title, priority, status, scheduled_start, scheduled_end, technician_id, client:clients!inner(name), technician:technicians(profile:profiles!inner(full_name))";

type OrderRecord = Omit<PlanningOrder, "client_name" | "technician_name"> & {
  client: { name: string };
  technician: { profile: { full_name: string } } | null;
};

function toOrder({ client, technician, ...order }: OrderRecord): PlanningOrder {
  return { ...order, client_name: client.name, technician_name: technician?.profile.full_name ?? null };
}

function fail(operation: string, error: unknown): never {
  logServerError(operation, error);
  throw new Error("No se pudo cargar la planificación.");
}

export type PlanningSource = { orders: PlanningOrder[]; technicians: PlanningTechnician[] };

export async function getPlanningSource(from: string, days: number): Promise<PlanningSource> {
  await requireRole("admin");
  const supabase = await createClient();

  const rangeStart = zonedMidnightToIso(from);
  const rangeEnd = zonedMidnightToIso(from, days);
  const openStart = new Date(Date.parse(rangeStart) - DEFAULT_DURATION_MS).toISOString();

  const [orders, technicians, shifts, exceptions] = await Promise.all([
    supabase
      .from("work_orders")
      .select(ORDER_COLUMNS)
      .neq("status", "cancelled")
      .lt("scheduled_start", rangeEnd)
      .or(
        `scheduled_end.gt."${rangeStart}",and(scheduled_end.is.null,scheduled_start.gt."${openStart}")`,
      )
      .order("scheduled_start", { ascending: true })
      .order("code", { ascending: true })
      .limit(1000),
    /* Técnicos activos: ficha y acceso (como «En curso hoy» del panel). */
    supabase
      .from("technicians")
      .select("id, phone, specialty, profile:profiles!inner(full_name, is_active)")
      .eq("is_active", true)
      .limit(1000),
    /* Turnos (#65): semana tipo y excepciones del rango [from, from + days). */
    supabase.from("technician_shifts").select("technician_id, weekday, shift").limit(10000),
    supabase
      .from("shift_exceptions")
      .select("technician_id, date, kind, shift")
      .gte("date", from)
      .lt("date", addDaysToKey(from, days))
      .limit(10000),
  ]);

  if (orders.error) fail("planning.orders", orders.error);
  if (technicians.error) fail("planning.technicians", technicians.error);
  if (shifts.error) fail("planning.shifts", shifts.error);
  if (exceptions.error) fail("planning.shift_exceptions", exceptions.error);

  const weeks = new Map<string, WeekShift[]>();
  for (const { technician_id, weekday, shift } of shifts.data) {
    weeks.set(technician_id, [...(weeks.get(technician_id) ?? []), { weekday: weekday as Weekday, shift }]);
  }
  const exceptionsBy = new Map<string, ShiftException[]>();
  for (const { technician_id, date, kind, shift } of exceptions.data) {
    exceptionsBy.set(technician_id, [...(exceptionsBy.get(technician_id) ?? []), { date, kind, shift }]);
  }

  return {
    orders: orders.data.map(toOrder),
    technicians: technicians.data
      .filter(({ profile }) => profile.is_active)
      .map(({ id, phone, specialty, profile }) => ({
        id,
        name: profile.full_name,
        phone,
        specialty,
        week: weeks.get(id) ?? [],
        exceptions: exceptionsBy.get(id) ?? [],
      })),
  };
}
