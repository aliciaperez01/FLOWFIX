"use server";

import { revalidatePath } from "next/cache";

import { requireRole } from "@/lib/auth/session";
import { classifyDbError } from "@/lib/errors/db";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";
import {
  CLIENT_FIELDS,
  clientIdSchema,
  clientSchema,
  type ClientField,
} from "@/lib/validation/clients";
import type { Database } from "@/types/supabase";

export type ClientFormState = {
  status: "idle" | "error" | "success";
  message: string | null;
  fieldErrors: Partial<Record<ClientField, string>>;
  /* Lo enviado, para no perderlo si hay error (React reinicia el formulario tras la acción). */
  values: Partial<Record<ClientField, string>>;
};

export type ClientStatusState = { status: "idle" | "error" | "success"; message: string | null };

type ActivityAction = Database["public"]["Tables"]["activity_logs"]["Insert"]["action"];
type SupabaseServer = Awaited<ReturnType<typeof createClient>>;

const DUPLICATE_TAX_ID = "Ya existe un cliente con este CIF/NIF. Revísalo o busca el cliente existente.";
const GENERIC_ERROR = "No se pudo guardar el cliente. Inténtalo de nuevo.";

function readValues(formData: FormData): Partial<Record<ClientField, string>> {
  const values: Partial<Record<ClientField, string>> = {};
  for (const field of CLIENT_FIELDS) {
    const raw = formData.get(field);
    values[field] = typeof raw === "string" ? raw : "";
  }
  return values;
}

function parseClient(formData: FormData): ClientFormState | { data: ReturnType<typeof clientSchema.parse> } {
  const values = readValues(formData);
  const parsed = clientSchema.safeParse(values);
  if (parsed.success) return { data: parsed.data };

  const fieldErrors: ClientFormState["fieldErrors"] = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as ClientField;
    fieldErrors[field] ??= issue.message;
  }
  return { status: "error", message: "Revisa los campos marcados.", fieldErrors, values };
}

function failure(values: ClientFormState["values"], error: unknown): ClientFormState {
  if (classifyDbError(error) === "conflict") {
    return { status: "error", message: DUPLICATE_TAX_ID, fieldErrors: { tax_id: DUPLICATE_TAX_ID }, values };
  }
  return { status: "error", message: GENERIC_ERROR, fieldErrors: {}, values };
}

/*
 * Registro de actividad (RN-04). Va después de la escritura: si falla, el cambio
 * ya está guardado y no se revierte; se deja constancia en el log del servidor.
 */
async function logActivity(
  supabase: SupabaseServer,
  actorId: string,
  action: ActivityAction,
  clientId: string,
  details: Record<string, string | boolean>,
) {
  const { error } = await supabase.from("activity_logs").insert({
    actor_id: actorId,
    action,
    entity_type: "client",
    entity_id: clientId,
    details,
  });
  if (error) logServerError("clients.activity_log", error, { action, clientId });
}

/* Alta de cliente (F-CLI-1). Solo admin: guard en servidor (RN-05) y RLS. */
export async function createClientAction(
  _prev: ClientFormState,
  formData: FormData,
): Promise<ClientFormState> {
  const user = await requireRole("admin");
  const parsed = parseClient(formData);
  if (!("data" in parsed)) return parsed;

  const supabase = await createClient();
  const { data, error } = await supabase.from("clients").insert(parsed.data).select("id, name").single();
  if (error || !data) {
    if (error) logServerError("clients.create", error);
    return failure(readValues(formData), error);
  }

  await logActivity(supabase, user.id, "create", data.id, { name: data.name });
  revalidatePath("/clients");
  return { status: "success", message: `Cliente «${data.name}» creado.`, fieldErrors: {}, values: {} };
}

/* Edición de cliente (F-CLI-1). El id viene del formulario y se valida; la RLS limita al admin. */
export async function updateClientAction(
  _prev: ClientFormState,
  formData: FormData,
): Promise<ClientFormState> {
  const user = await requireRole("admin");
  const values = readValues(formData);
  const id = clientIdSchema.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: "Cliente no válido.", fieldErrors: {}, values };

  const parsed = parseClient(formData);
  if (!("data" in parsed)) return parsed;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clients")
    .update(parsed.data)
    .eq("id", id.data)
    .select("id, name")
    .maybeSingle();
  if (error) {
    logServerError("clients.update", error, { clientId: id.data });
    return failure(values, error);
  }
  if (!data) return { status: "error", message: "El cliente ya no existe.", fieldErrors: {}, values };

  await logActivity(supabase, user.id, "update", data.id, { name: data.name });
  revalidatePath("/clients");
  return { status: "success", message: `Cliente «${data.name}» actualizado.`, fieldErrors: {}, values: {} };
}

/*
 * Baja lógica y reactivación (F-CLI-2, RN-06): solo cambia `is_active`; nunca
 * se borra la fila. La reactivación se registra como `update` porque
 * `activity_logs.action` no tiene un valor propio para ella.
 */
export async function setClientActiveAction(
  _prev: ClientStatusState,
  formData: FormData,
): Promise<ClientStatusState> {
  const user = await requireRole("admin");
  const id = clientIdSchema.safeParse(formData.get("id"));
  const active = formData.get("active");
  if (!id.success || (active !== "true" && active !== "false")) {
    return { status: "error", message: "Solicitud no válida." };
  }
  const isActive = active === "true";

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clients")
    .update({ is_active: isActive })
    .eq("id", id.data)
    .select("id, name")
    .maybeSingle();
  if (error) {
    logServerError("clients.set_active", error, { clientId: id.data });
    return { status: "error", message: "No se pudo cambiar el estado. Inténtalo de nuevo." };
  }
  if (!data) return { status: "error", message: "El cliente ya no existe." };

  await logActivity(
    supabase,
    user.id,
    isActive ? "update" : "deactivate",
    data.id,
    isActive ? { name: data.name, is_active: true } : { name: data.name },
  );
  revalidatePath("/clients");
  return {
    status: "success",
    message: isActive ? `Cliente «${data.name}» reactivado.` : `Cliente «${data.name}» desactivado.`,
  };
}
