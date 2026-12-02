"use server";

import { revalidatePath } from "next/cache";

import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import {
  TECHNICIAN_FIELDS,
  technicianIdSchema,
  technicianSchema,
  type TechnicianField,
} from "@/lib/validation/technicians";
import type { Database } from "@/types/supabase";

export type TechnicianFormState = {
  status: "idle" | "error" | "success";
  message: string | null;
  fieldErrors: Partial<Record<TechnicianField, string>>;
  /* Lo enviado, para no perderlo si hay error (React reinicia el formulario tras la acción). */
  values: Partial<Record<TechnicianField, string>>;
};

export type TechnicianStatusState = { status: "idle" | "error" | "success"; message: string | null };

type ActivityAction = Database["public"]["Tables"]["activity_logs"]["Insert"]["action"];
type SupabaseServer = Awaited<ReturnType<typeof createClient>>;

const GENERIC_ERROR = "No se pudo guardar el técnico. Inténtalo de nuevo.";
const NOT_FOUND = "El técnico ya no existe.";

function readValues(formData: FormData): Partial<Record<TechnicianField, string>> {
  const values: Partial<Record<TechnicianField, string>> = {};
  for (const field of TECHNICIAN_FIELDS) {
    const raw = formData.get(field);
    values[field] = typeof raw === "string" ? raw : "";
  }
  return values;
}

/* Registro de actividad (RN-04), después de la escritura; si falla se deja constancia en el log. */
async function logActivity(
  supabase: SupabaseServer,
  actorId: string,
  action: ActivityAction,
  technicianId: string,
  details: Record<string, string | boolean>,
) {
  const { error } = await supabase.from("activity_logs").insert({
    actor_id: actorId,
    action,
    entity_type: "technician",
    entity_id: technicianId,
    details,
  });
  if (error) console.error("activity_logs: no se pudo registrar la acción", action, technicianId, error.code);
}

/*
 * Edición de técnico (F-TEC-1): `phone` y `specialty` en `technicians` y
 * `full_name` en `profiles` (solo si cambia). Son dos escrituras sin
 * transacción (no hay RPC y no se cambia el esquema): se valida todo antes y
 * se avisa si la segunda falla. Solo admin: guard (RN-05) y RLS.
 */
export async function updateTechnicianAction(
  _prev: TechnicianFormState,
  formData: FormData,
): Promise<TechnicianFormState> {
  const user = await requireRole("admin");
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
  const { data: current, error: readError } = await supabase
    .from("technicians")
    .select("id, profile_id, profile:profiles!inner(full_name)")
    .eq("id", id.data)
    .maybeSingle();
  if (readError) return { status: "error", message: GENERIC_ERROR, fieldErrors: {}, values };
  if (!current) return { status: "error", message: NOT_FOUND, fieldErrors: {}, values };

  const { data: updated, error: techError } = await supabase
    .from("technicians")
    .update({ phone, specialty })
    .eq("id", current.id)
    .select("id")
    .maybeSingle();
  if (techError) return { status: "error", message: GENERIC_ERROR, fieldErrors: {}, values };
  if (!updated) return { status: "error", message: NOT_FOUND, fieldErrors: {}, values };

  if (full_name !== current.profile.full_name) {
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .update({ full_name })
      .eq("id", current.profile_id)
      .select("id")
      .maybeSingle();
    if (profileError || !profile) {
      return {
        status: "error",
        message: "Se guardaron el teléfono y la especialidad, pero no el nombre. Inténtalo de nuevo.",
        fieldErrors: {},
        values,
      };
    }
  }

  await logActivity(supabase, user.id, "update", current.id, { full_name });
  revalidatePath("/technicians");
  return { status: "success", message: `Técnico «${full_name}» actualizado.`, fieldErrors: {}, values: {} };
}

/*
 * Baja lógica y reactivación (F-TEC-2, RN-06): solo cambia `technicians.is_active`
 * (deja de ser asignable); no toca el acceso del usuario ni borra filas.
 * La reactivación se registra como `update` (no hay acción propia en activity_logs).
 */
export async function setTechnicianActiveAction(
  _prev: TechnicianStatusState,
  formData: FormData,
): Promise<TechnicianStatusState> {
  const user = await requireRole("admin");
  const id = technicianIdSchema.safeParse(formData.get("id"));
  const active = formData.get("active");
  if (!id.success || (active !== "true" && active !== "false")) {
    return { status: "error", message: "Solicitud no válida." };
  }
  const isActive = active === "true";

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("technicians")
    .update({ is_active: isActive })
    .eq("id", id.data)
    .select("id, profile:profiles!inner(full_name)")
    .maybeSingle();
  if (error) return { status: "error", message: "No se pudo cambiar el estado. Inténtalo de nuevo." };
  if (!data) return { status: "error", message: NOT_FOUND };

  const name = data.profile.full_name;
  await logActivity(
    supabase,
    user.id,
    isActive ? "update" : "deactivate",
    data.id,
    isActive ? { full_name: name, is_active: true } : { full_name: name },
  );
  revalidatePath("/technicians");
  return {
    status: "success",
    message: isActive ? `Técnico «${name}» reactivado.` : `Técnico «${name}» desactivado.`,
  };
}
