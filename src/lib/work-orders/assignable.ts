"use server";

import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";
import { assignableQuerySchema, type AssignableQuery } from "@/lib/validation/work-orders";
import { workOrderErrorMessage } from "./errors";

export type AssignableTechnician = { id: string; name: string; weekHours: number };

export type AssignableResult =
  /* Sin inicio planificado no se ofrece ningún técnico (F-OT-2). */
  | { status: "no-date" }
  | {
      status: "ok";
      technicians: AssignableTechnician[];
      /* Si el técnico consultado no es asignable en la franja: por qué (mensaje para el admin). */
      unavailable: string | null;
    }
  | { status: "error"; message: string };

const LOAD_ERROR = "No se pudieron cargar los técnicos disponibles. Inténtalo de nuevo.";
const UNAVAILABLE = "El técnico no está disponible en esa franja.";

/*
 * Técnicos asignables para la franja de una orden (F-OT-2, RN-09, #64): RPC
 * `assignable_technicians` (activos, con turno que cubre la franja y dentro de
 * 40 h/semana y 2 días libres). Si se pasa `technician_id` y no está en la
 * lista, `assignment_problem` dice por qué (mismo texto que el bloqueo de la BD,
 * traducido por `workOrderErrorMessage`). Solo lectura; solo admin (guard,
 * función y RLS). La BD vuelve a comprobarlo al guardar.
 */
export async function listAssignableTechnicians(query: AssignableQuery): Promise<AssignableResult> {
  await requireRole("admin");
  const parsed = assignableQuerySchema.safeParse(query);
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? LOAD_ERROR };
  }
  const { scheduled_start, scheduled_end, exclude_order_id, technician_id } = parsed.data;
  if (!scheduled_start) return { status: "no-date" };

  const supabase = await createClient();
  /* Los tipos generados no marcan los argumentos como nullables, pero la función admite null. */
  const { data, error } = await supabase.rpc("assignable_technicians", {
    p_start: scheduled_start,
    p_end: scheduled_end as string,
    p_exclude_order: exclude_order_id ?? undefined,
  });
  if (error) {
    logServerError("work_orders.assignable", error);
    return { status: "error", message: LOAD_ERROR };
  }

  const technicians = (data ?? []).map((row) => ({
    id: row.id,
    name: row.full_name,
    weekHours: Number(row.week_hours),
  }));

  let unavailable: string | null = null;
  if (technician_id && !technicians.some((technician) => technician.id === technician_id)) {
    const problem = await supabase.rpc("assignment_problem", {
      p_technician_id: technician_id,
      p_start: scheduled_start,
      p_end: scheduled_end as string,
      p_exclude_order: exclude_order_id ?? undefined,
    });
    if (problem.error) logServerError("work_orders.assignment_problem", problem.error);
    unavailable = problem.data
      ? workOrderErrorMessage({ code: "23514", message: problem.data }, UNAVAILABLE)
      : UNAVAILABLE;
  }

  return { status: "ok", technicians, unavailable };
}
