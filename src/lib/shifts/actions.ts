"use server";

import { revalidatePath } from "next/cache";

import { requireRole } from "@/lib/auth/session";
import { classifyDbError } from "@/lib/errors/db";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";
import { readWeek, shiftExceptionSchema, shiftIdSchema, type ShiftExceptionField } from "./schema";
import { weekError } from "./shifts";

export type ShiftActionState = {
  status: "idle" | "error" | "success";
  message: string | null;
  fieldErrors?: Partial<Record<ShiftExceptionField, string>>;
};

const FORBIDDEN = "No tienes permiso para gestionar turnos.";
const NOT_FOUND_TECH = "El técnico ya no existe.";

/* Regla incumplida (23514/23505 de los triggers de turnos) → mensaje en español. */
const RULE_MESSAGES: [string, string][] = [
  ["SHIFT_MAX_DAYS", "Un técnico trabaja como máximo 5 días a la semana: deja al menos 2 libres."],
  ["SHIFT_EXTRA_ON_SHIFT_DAY", "Hay un turno extra en un día que ya tiene turno en la semana tipo. Un turno extra solo va en un día libre: revisa la semana o quita el turno extra."],
  ["SHIFT_REST_DAYS", "La semana quedaría con menos de 2 días libres (RN-09). Revisa los turnos extra de esa semana."],
  ["SHIFT_OFF_HAS_ORDERS", "El técnico tiene órdenes asignadas o en curso en un día que quedaría libre. Reasígnalas antes de dejarlo libre."],
  ["SHIFT_EXCEPTION_EXISTS", "El técnico ya tiene una excepción ese día. Bórrala antes de crear otra."],
  ["SHIFT_INVALID", "Los datos del turno no son válidos."],
];

function shiftErrorMessage(error: unknown, fallback: string, notFound = NOT_FOUND_TECH): string {
  const category = classifyDbError(error);
  if (category === "forbidden") return FORBIDDEN;
  if (category === "not_found") return notFound;
  if (category === "rule" || category === "conflict") {
    const message = (error as { message?: string }).message ?? "";
    const match = RULE_MESSAGES.find(([prefix]) => message.includes(prefix));
    if (match) return match[1];
  }
  return fallback;
}

/*
 * Semana tipo (F-TEC-3): RPC `set_technician_week`, que reemplaza los turnos y
 * registra la acción en la misma transacción. Máximo 5 días (RN-09) en la
 * interfaz, aquí y en el trigger.
 */
export async function setTechnicianWeekAction(
  _prev: ShiftActionState,
  formData: FormData,
): Promise<ShiftActionState> {
  await requireRole("admin");
  const id = shiftIdSchema.safeParse(formData.get("technician_id"));
  const week = readWeek(formData);
  if (!id.success || week === null) return { status: "error", message: "Solicitud no válida." };

  const invalid = weekError(week);
  if (invalid) return { status: "error", message: invalid };

  const supabase = await createClient();
  const { data: name, error } = await supabase.rpc("set_technician_week", {
    p_technician_id: id.data,
    p_days: week,
  });
  if (error) {
    logServerError("shifts.set_week", error, { technicianId: id.data });
    return { status: "error", message: shiftErrorMessage(error, "No se pudo guardar la semana tipo. Inténtalo de nuevo.") };
  }

  revalidatePath(`/technicians/${id.data}`);
  return { status: "success", message: `Semana tipo de «${name}» guardada.` };
}

/* Alta de excepción (F-TEC-4): libre con motivo o turno extra en un día libre. */
export async function addShiftExceptionAction(
  _prev: ShiftActionState,
  formData: FormData,
): Promise<ShiftActionState> {
  await requireRole("admin");
  const id = shiftIdSchema.safeParse(formData.get("technician_id"));
  if (!id.success) return { status: "error", message: "Solicitud no válida." };

  const raw = (key: string) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  const parsed = shiftExceptionSchema.safeParse({
    date: raw("date"),
    kind: raw("kind"),
    shift: raw("shift"),
    reason: raw("reason"),
  });
  if (!parsed.success) {
    const fieldErrors: Partial<Record<ShiftExceptionField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as ShiftExceptionField;
      fieldErrors[field] ??= issue.message;
    }
    return { status: "error", message: "Revisa los campos marcados.", fieldErrors };
  }
  const input = parsed.data;

  const supabase = await createClient();
  /* Los tipos generados no marcan p_shift/p_reason como nullables, pero la función admite null. */
  const { error } = await supabase.rpc("add_shift_exception", {
    p_technician_id: id.data,
    p_date: input.date,
    p_kind: input.kind,
    p_shift: input.shift as "morning",
    p_reason: input.reason as string,
  });
  if (error) {
    logServerError("shifts.add_exception", error, { technicianId: id.data });
    return { status: "error", message: shiftErrorMessage(error, "No se pudo guardar la excepción. Inténtalo de nuevo.") };
  }

  revalidatePath(`/technicians/${id.data}`);
  return {
    status: "success",
    message: input.kind === "off" ? "Día libre añadido." : "Turno extra añadido.",
  };
}

/* Baja de excepción (borrado físico; el cambio queda en activity_logs). */
export async function removeShiftExceptionAction(
  _prev: ShiftActionState,
  formData: FormData,
): Promise<ShiftActionState> {
  await requireRole("admin");
  const id = shiftIdSchema.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: "Solicitud no válida." };

  const supabase = await createClient();
  const { data: technicianId, error } = await supabase.rpc("remove_shift_exception", { p_id: id.data });
  if (error) {
    logServerError("shifts.remove_exception", error, { exceptionId: id.data });
    return {
      status: "error",
      message: shiftErrorMessage(error, "No se pudo quitar la excepción. Inténtalo de nuevo.", "La excepción ya no existe."),
    };
  }

  revalidatePath(`/technicians/${technicianId}`);
  return { status: "success", message: "Excepción quitada." };
}
