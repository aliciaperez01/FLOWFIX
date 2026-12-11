"use server";

import { revalidatePath } from "next/cache";

import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";
import {
  WORK_ORDER_CREATE_FIELDS,
  WORK_ORDER_UPDATE_FIELDS,
  workOrderAssignSchema,
  workOrderCompleteSchema,
  workOrderCreateSchema,
  workOrderIdSchema,
  workOrderUpdateSchema,
  type WorkOrderField,
} from "@/lib/validation/work-orders";
import { WORK_ORDER_ERRORS, workOrderErrorMessage } from "./errors";

export type WorkOrderFormState = {
  status: "idle" | "error" | "success";
  message: string | null;
  fieldErrors: Partial<Record<WorkOrderField, string>>;
  /* Lo enviado, para no perderlo si hay error (React reinicia el formulario tras la acción). */
  values: Partial<Record<WorkOrderField, string>>;
};

export type WorkOrderActionState = { status: "idle" | "error" | "success"; message: string | null };

const SAVE_ERROR = "No se pudo guardar la orden. Inténtalo de nuevo.";
const ASSIGN_ERROR = "No se pudo cambiar la asignación. Inténtalo de nuevo.";
const CANCEL_ERROR = "No se pudo cancelar la orden. Inténtalo de nuevo.";

function readValues(
  formData: FormData,
  fields: readonly WorkOrderField[],
): Partial<Record<WorkOrderField, string>> {
  const values: Partial<Record<WorkOrderField, string>> = {};
  for (const field of fields) {
    const raw = formData.get(field);
    values[field] = typeof raw === "string" ? raw : "";
  }
  return values;
}

function fieldErrorsFrom(issues: { path: PropertyKey[]; message: string }[]) {
  const fieldErrors: WorkOrderFormState["fieldErrors"] = {};
  for (const issue of issues) {
    const field = issue.path[0] as WorkOrderField;
    fieldErrors[field] ??= issue.message;
  }
  return fieldErrors;
}

/*
 * Alta de orden (F-OT-1): RPC `create_work_order`. Sin técnico nace `pending`;
 * con técnico, `assigned`. La orden, su historial (trigger) y `activity_logs`
 * van en una transacción. Solo admin: guard (RN-05), función y RLS.
 */
export async function createWorkOrderAction(
  _prev: WorkOrderFormState,
  formData: FormData,
): Promise<WorkOrderFormState> {
  await requireRole("admin");
  const values = readValues(formData, WORK_ORDER_CREATE_FIELDS);

  const parsed = workOrderCreateSchema.safeParse(values);
  if (!parsed.success) {
    return {
      status: "error",
      message: "Revisa los campos marcados.",
      fieldErrors: fieldErrorsFrom(parsed.error.issues),
      values,
    };
  }
  const input = parsed.data;

  const supabase = await createClient();
  /* Los tipos generados no marcan los argumentos como nullables, pero la función admite null. */
  const { data, error } = await supabase.rpc("create_work_order", {
    p_client_id: input.client_id,
    p_title: input.title,
    p_description: input.description as string,
    p_priority: input.priority,
    p_type: input.type,
    p_scheduled_start: input.scheduled_start as string,
    p_scheduled_end: input.scheduled_end as string,
    p_technician_id: input.technician_id as string,
  });
  if (error) {
    logServerError("work_orders.create", error);
    return { status: "error", message: workOrderErrorMessage(error, SAVE_ERROR), fieldErrors: {}, values };
  }

  revalidatePath("/dashboard");
  revalidatePath("/work-orders");
  const code = data?.[0]?.code ?? "";
  return {
    status: "success",
    message: input.technician_id ? `Orden ${code} creada y asignada.` : `Orden ${code} creada sin técnico.`,
    fieldErrors: {},
    values: {},
  };
}

/* Panel, lista y detalle del admin (§6.4, F-OT-6) tras cambiar una orden. */
function revalidateAdminOrder(id: string) {
  revalidatePath("/dashboard");
  revalidatePath("/work-orders");
  revalidatePath(`/work-orders/${id}`);
}

/*
 * Edición de datos (F-OT-1): RPC `update_work_order`. No cambia estado ni
 * técnico; el trigger rechaza órdenes `completed`/`cancelled` (SPEC §4).
 */
export async function updateWorkOrderAction(
  _prev: WorkOrderFormState,
  formData: FormData,
): Promise<WorkOrderFormState> {
  await requireRole("admin");
  const values = readValues(formData, WORK_ORDER_UPDATE_FIELDS);
  const id = workOrderIdSchema.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: "Orden no válida.", fieldErrors: {}, values };

  const parsed = workOrderUpdateSchema.safeParse(values);
  if (!parsed.success) {
    return {
      status: "error",
      message: "Revisa los campos marcados.",
      fieldErrors: fieldErrorsFrom(parsed.error.issues),
      values,
    };
  }
  const input = parsed.data;

  const supabase = await createClient();
  const { data: code, error } = await supabase.rpc("update_work_order", {
    p_id: id.data,
    p_title: input.title,
    p_description: input.description as string,
    p_priority: input.priority,
    p_type: input.type,
    p_scheduled_start: input.scheduled_start as string,
    p_scheduled_end: input.scheduled_end as string,
  });
  if (error) {
    logServerError("work_orders.update", error, { orderId: id.data });
    return { status: "error", message: workOrderErrorMessage(error, SAVE_ERROR), fieldErrors: {}, values };
  }

  revalidateAdminOrder(id.data);
  return { status: "success", message: `Orden ${code} actualizada.`, fieldErrors: {}, values: {} };
}

/*
 * Asignar, reasignar o desasignar (F-OT-2): RPC `assign_work_order`. Las
 * transiciones de SPEC §4, RN-01 y el historial (RN-04) los aplican los triggers.
 */
export async function assignWorkOrderAction(
  _prev: WorkOrderActionState,
  formData: FormData,
): Promise<WorkOrderActionState> {
  await requireRole("admin");
  const parsed = workOrderAssignSchema.safeParse({
    id: formData.get("id"),
    technician_id: formData.get("technician_id") ?? "",
  });
  if (!parsed.success) return { status: "error", message: "Solicitud no válida." };
  const { id, technician_id } = parsed.data;

  const supabase = await createClient();
  const { data: code, error } = await supabase.rpc("assign_work_order", {
    p_id: id,
    p_technician_id: technician_id as string,
  });
  if (error) {
    logServerError("work_orders.assign", error, { orderId: id });
    return { status: "error", message: workOrderErrorMessage(error, ASSIGN_ERROR) };
  }

  revalidateAdminOrder(id);
  return {
    status: "success",
    message: technician_id ? `Orden ${code} asignada.` : `Orden ${code} sin técnico (pendiente).`,
  };
}

/* Cancelación (F-OT-1, RN-06): RPC `cancel_work_order`. Nunca borra la orden. */
export async function cancelWorkOrderAction(
  _prev: WorkOrderActionState,
  formData: FormData,
): Promise<WorkOrderActionState> {
  await requireRole("admin");
  const id = workOrderIdSchema.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: "Solicitud no válida." };

  const supabase = await createClient();
  const { data: code, error } = await supabase.rpc("cancel_work_order", { p_id: id.data });
  if (error) {
    logServerError("work_orders.cancel", error, { orderId: id.data });
    return { status: "error", message: workOrderErrorMessage(error, CANCEL_ERROR) };
  }

  revalidateAdminOrder(id.data);
  return { status: "success", message: `Orden ${code} cancelada.` };
}

/* ------------------------------------------------------------------ */
/* Técnico (F-OT-5): iniciar y completar sus órdenes                   */
/* ------------------------------------------------------------------ */

const START_ERROR = "No se pudo iniciar la orden. Inténtalo de nuevo.";
const COMPLETE_ERROR = "No se pudo completar la orden. Inténtalo de nuevo.";

export type CompleteWorkOrderState = WorkOrderActionState & {
  fieldError: string | null;
  /* Notas enviadas, para no perderlas si hay error. */
  notes: string;
};

function revalidateMyOrder(id: string) {
  revalidatePath("/my-orders");
  revalidatePath(`/my-orders/${id}`);
}

/*
 * Iniciar (`assigned → in_progress`, SPEC §4): un solo UPDATE; el trigger
 * valida la transición y el rol (RN-05) y escribe el historial (RN-04) en la
 * misma transacción. Sin filas = la orden no es suya (RLS) o no existe.
 */
export async function startWorkOrderAction(
  _prev: WorkOrderActionState,
  formData: FormData,
): Promise<WorkOrderActionState> {
  await requireRole("technician");
  const id = workOrderIdSchema.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: "Solicitud no válida." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_orders")
    /* started_at lo fija la BD con now() (trigger, DATABASE §4). */
    .update({ status: "in_progress" })
    .eq("id", id.data)
    .select("code")
    .maybeSingle();
  if (error) {
    logServerError("work_orders.start", error, { orderId: id.data });
    return { status: "error", message: workOrderErrorMessage(error, START_ERROR) };
  }
  if (!data) return { status: "error", message: WORK_ORDER_ERRORS.notAssigned };

  revalidateMyOrder(id.data);
  return { status: "success", message: `Orden ${data.code} iniciada.` };
}

/*
 * Completar (`in_progress → completed`, SPEC §4) con notas obligatorias
 * (RN-02, también CHECK en la BD). Un solo UPDATE, como al iniciar.
 */
export async function completeWorkOrderAction(
  _prev: CompleteWorkOrderState,
  formData: FormData,
): Promise<CompleteWorkOrderState> {
  await requireRole("technician");
  const rawNotes = formData.get("resolution_notes");
  const notes = typeof rawNotes === "string" ? rawNotes : "";

  const parsed = workOrderCompleteSchema.safeParse({ id: formData.get("id"), resolution_notes: notes });
  if (!parsed.success) {
    const notesIssue = parsed.error.issues.find((issue) => issue.path[0] === "resolution_notes");
    return notesIssue
      ? { status: "error", message: "Revisa los campos marcados.", fieldError: notesIssue.message, notes }
      : { status: "error", message: "Solicitud no válida.", fieldError: null, notes };
  }
  const { id, resolution_notes } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_orders")
    /* completed_at lo fija la BD con now() (trigger, DATABASE §4). */
    .update({ status: "completed", resolution_notes })
    .eq("id", id)
    .select("code")
    .maybeSingle();
  if (error) {
    logServerError("work_orders.complete", error, { orderId: id });
    return { status: "error", message: workOrderErrorMessage(error, COMPLETE_ERROR), fieldError: null, notes };
  }
  if (!data) return { status: "error", message: WORK_ORDER_ERRORS.notAssigned, fieldError: null, notes };

  revalidateMyOrder(id);
  return { status: "success", message: `Orden ${data.code} completada.`, fieldError: null, notes: "" };
}
