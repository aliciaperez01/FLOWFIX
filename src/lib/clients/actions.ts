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
  type ClientInput,
} from "@/lib/validation/clients";

export type ClientFormState = {
  status: "idle" | "error" | "success";
  message: string | null;
  fieldErrors: Partial<Record<ClientField, string>>;
  /* Lo enviado, para no perderlo si hay error (React reinicia el formulario tras la acción). */
  values: Partial<Record<ClientField, string>>;
};

export type ClientStatusState = { status: "idle" | "error" | "success"; message: string | null };

const DUPLICATE_TAX_ID = "Ya existe un cliente con este CIF/NIF. Revísalo o busca el cliente existente.";
const GENERIC_ERROR = "No se pudo guardar el cliente. Inténtalo de nuevo.";
const MISSING_CLIENT = "El cliente ya no existe.";

function readValues(formData: FormData): Partial<Record<ClientField, string>> {
  const values: Partial<Record<ClientField, string>> = {};
  for (const field of CLIENT_FIELDS) {
    const raw = formData.get(field);
    values[field] = typeof raw === "string" ? raw : "";
  }
  return values;
}

function parseClient(formData: FormData): ClientFormState | { data: ClientInput } {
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

/* Parámetros comunes de las RPC create_client y update_client (los tipos generados no marcan null). */
function rpcFields(data: ClientInput) {
  return {
    p_name: data.name,
    p_tax_id: data.tax_id as string,
    p_contact_name: data.contact_name as string,
    p_email: data.email as string,
    p_phone: data.phone as string,
    p_address: data.address as string,
  };
}

/*
 * Las escrituras van por RPC (DATABASE §4): el cliente y su registro en
 * activity_logs (RN-04) se guardan en una sola transacción, o nada.
 */

/* Alta de cliente (F-CLI-1). Solo admin: guard en servidor (RN-05), is_admin() en la RPC y RLS. */
export async function createClientAction(
  _prev: ClientFormState,
  formData: FormData,
): Promise<ClientFormState> {
  await requireRole("admin");
  const parsed = parseClient(formData);
  if (!("data" in parsed)) return parsed;

  const supabase = await createClient();
  const { data: rows, error } = await supabase.rpc("create_client", rpcFields(parsed.data));
  const data = rows?.[0];
  if (error || !data) {
    if (error) logServerError("clients.create", error);
    return failure(readValues(formData), error);
  }

  revalidatePath("/clients");
  return { status: "success", message: `Cliente «${data.name}» creado.`, fieldErrors: {}, values: {} };
}

/* Edición de cliente (F-CLI-1). El id viene del formulario y se valida; P0002 = ya no existe. */
export async function updateClientAction(
  _prev: ClientFormState,
  formData: FormData,
): Promise<ClientFormState> {
  await requireRole("admin");
  const values = readValues(formData);
  const id = clientIdSchema.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: "Cliente no válido.", fieldErrors: {}, values };

  const parsed = parseClient(formData);
  if (!("data" in parsed)) return parsed;

  const supabase = await createClient();
  const { data: name, error } = await supabase.rpc("update_client", {
    p_id: id.data,
    ...rpcFields(parsed.data),
  });
  if (error && classifyDbError(error) === "not_found") {
    return { status: "error", message: MISSING_CLIENT, fieldErrors: {}, values };
  }
  if (error || !name) {
    if (error) logServerError("clients.update", error, { clientId: id.data });
    return failure(values, error);
  }

  revalidatePath("/clients");
  return { status: "success", message: `Cliente «${name}» actualizado.`, fieldErrors: {}, values: {} };
}

/*
 * Baja lógica y reactivación (F-CLI-2, RN-06): solo cambia `is_active`; nunca
 * se borra la fila. La RPC registra `deactivate` o `activate`.
 */
export async function setClientActiveAction(
  _prev: ClientStatusState,
  formData: FormData,
): Promise<ClientStatusState> {
  await requireRole("admin");
  const id = clientIdSchema.safeParse(formData.get("id"));
  const active = formData.get("active");
  if (!id.success || (active !== "true" && active !== "false")) {
    return { status: "error", message: "Solicitud no válida." };
  }
  const isActive = active === "true";

  const supabase = await createClient();
  const { data: name, error } = await supabase.rpc("set_client_active", {
    p_id: id.data,
    p_active: isActive,
  });
  if (error && classifyDbError(error) === "not_found") {
    return { status: "error", message: MISSING_CLIENT };
  }
  if (error || !name) {
    if (error) logServerError("clients.set_active", error, { clientId: id.data });
    return { status: "error", message: "No se pudo cambiar el estado. Inténtalo de nuevo." };
  }

  revalidatePath("/clients");
  return {
    status: "success",
    message: isActive ? `Cliente «${name}» reactivado.` : `Cliente «${name}» desactivado.`,
  };
}
