import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";
import type { ShiftExceptionKind, ShiftKind, Weekday, WeekShift } from "./shifts";

export type ShiftExceptionRow = {
  id: string;
  date: string;
  kind: ShiftExceptionKind;
  shift: ShiftKind | null;
  reason: string | null;
};

export type TechnicianShifts = {
  technician: { id: string; full_name: string; specialty: string | null; is_active: boolean };
  week: WeekShift[];
  exceptions: ShiftExceptionRow[];
};

const LOAD_ERROR = "No se pudieron cargar los turnos del técnico.";
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/*
 * Turnos de un técnico para el admin (F-TEC-3/4): semana tipo y excepciones
 * desde `fromDate` (las pasadas no se muestran). null si el id no es válido o
 * el técnico no existe. Guard aquí además de en la página (RN-05); RLS detrás.
 */
export async function getTechnicianShifts(id: string, fromDate: string): Promise<TechnicianShifts | null> {
  await requireRole("admin");
  if (!ID.test(id)) return null;
  const supabase = await createClient();

  const [technician, week, exceptions] = await Promise.all([
    supabase
      .from("technicians")
      .select("id, specialty, is_active, profile:profiles!inner(full_name)")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("technician_shifts").select("weekday, shift").eq("technician_id", id).order("weekday"),
    supabase
      .from("shift_exceptions")
      .select("id, date, kind, shift, reason")
      .eq("technician_id", id)
      .gte("date", fromDate)
      .order("date")
      .limit(200),
  ]);

  const error = technician.error ?? week.error ?? exceptions.error;
  if (error) {
    logServerError("shifts.get", error, { technicianId: id });
    throw new Error(LOAD_ERROR);
  }
  if (!technician.data) return null;

  const { profile, ...rest } = technician.data;
  return {
    technician: { ...rest, full_name: profile.full_name },
    week: (week.data ?? []).map((row) => ({ weekday: row.weekday as Weekday, shift: row.shift })),
    exceptions: exceptions.data ?? [],
  };
}
