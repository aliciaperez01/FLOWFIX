"use server";

import { revalidatePath } from "next/cache";

import { requireRole } from "@/lib/auth/session";
import { classifyDbError } from "@/lib/errors/db";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";
import {
  TECHNICIAN_FIELDS,
  technicianIdSchema,
  technicianSchema,
  type TechnicianField,
} from "@/lib/validation/technicians";

export type TechnicianFormState = {
  status: "idle" | "error" | "success";
  message: string | null;
  fieldErrors: Partial<Record<TechnicianField, string>>;
  /* Lo enviado, para no perderlo si hay error (React reinicia el formulario tras la acción). */
  values: Partial<Record<TechnicianField, string>>;
};

export type TechnicianStatusState = { status: "idle" | "error" | "success"; message: string | null };

const GENERIC_ERROR = "No se pudo guardar el técnico. Inténtalo de nuevo.";
const STATUS_ERROR = "No se pudo cambiar el estado. Inténtalo de nuevo.";
const NOT_FOUND = "El técnico ya no existe.";
const FORBIDDEN = "No tienes permiso para gestionar técnicos.";

/* Categoría del error de la RPC (ARCHITECTURE §8) → mensaje del módulo. */
function rpcErrorMessage(error: unknown, fallback: string): string {
  switch (classifyDbError(error)) {
    case "forbidden":
      return FORBIDDEN;
    case "not_found":
      return NOT_FOUND;
    default:
      return fallback;
  }
}

function readValues(formData: FormData): Partial<Record<TechnicianField, string>> {
  const values: Partial<Record<TechnicianField, string>> = {};
  for (const field of TECHNICIAN_FIELDS) {
    const raw = formData.get(field);
    values[field] = typeof raw === "string" ? raw : "";
  }
  return values;
}

/*
 * Edición de técnico (F-TEC-1): RPC `update_technician`, que en una sola
 * transacción actualiza `technicians` (phone, specialty), `profiles.full_name`
 * y registra la acción en `activity_logs` (RN-04). Todo o nada.
 * Solo admin: guard (RN-05), comprobación en la función y RLS.
 */
export async function updateTechnicianAction(
  _prev: TechnicianFormState,
  formData: FormData,
): Promise<TechnicianFormState> {
  await requireRole("admin");
  const values = readValues(formData);
  const id = technicianIdSchema.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: "Técnico no válido.", fieldErrors: {}, values };

  const parsed = technicianSchema.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: TechnicianFormState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as TechnicianField;
      fieldErrors[field] ??= issue.message;
    }
    return { status: "error", message: "Revisa los campos marcados.", fieldErrors, values };
  }
  const { full_name, phone, specialty } = parsed.data;

  const supabase = await createClient();
  /* Los tipos generados no marcan los argumentos como nullables, pero la función admite null. */
  const { error } = await supabase.rpc("update_technician", {
    p_id: id.data,
    p_full_name: full_name,
    p_phone: phone as string,
    p_specialty: specialty as string,
  });
  if (error) {
    logServerError("technicians.update", error, { technicianId: id.data });
    return { status: "error", message: rpcErrorMessage(error, GENERIC_ERROR), fieldErrors: {}, values };
  }

  revalidatePath("/technicians");
  return { status: "success", message: `Técnico «${full_name}» actualizado.`, fieldErrors: {}, values: {} };
}

/*
 * Baja lógica y reactivación (F-TEC-2, RN-06): RPC `set_technician_active`,
 * que cambia `technicians.is_active` y registra `deactivate` o `update`
 * (con `is_active: true`) en la misma transacción. No toca el acceso del
 * usuario ni borra filas.
 */
export async function setTechnicianActiveAction(
  _prev: TechnicianStatusState,
  formData: FormData,
): Promise<TechnicianStatusState> {
  await requireRole("admin");
  const id = technicianIdSchema.safeParse(formData.get("id"));
  const active = formData.get("active");
  if (!id.success || (active !== "true" && active !== "false")) {
    return { status: "error", message: "Solicitud no válida." };
  }
  const isActive = active === "true";

  const supabase = await createClient();
  const { data: name, error } = await supabase.rpc("set_technician_active", {
    p_id: id.data,
    p_active: isActive,
  });
  if (error) {
    logServerError("technicians.set_active", error, { technicianId: id.data });
    return { status: "error", message: rpcErrorMessage(error, STATUS_ERROR) };
  }

  revalidatePath("/technicians");
  return {
    status: "success",
    message: isActive ? `Técnico «${name}» reactivado.` : `Técnico «${name}» desactivado.`,
  };
}
