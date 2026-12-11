"use server";

import { revalidatePath } from "next/cache";

import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";
import {
  WORK_ORDER_UPDATE_FIELDS,
  workOrderUpdateSchema,
  type WorkOrderField,
} from "@/lib/validation/work-orders";
import { BILLING_ERRORS, billingErrorMessage } from "./errors";
import {
  QUOTE_FIELDS,
  SERVICE_FIELDS,
  billingIdSchema,
  quoteSchema,
  serviceSchema,
  type QuoteField,
  type ServiceField,
  type WorkOrderLinesField,
  workOrderLinesSchema,
} from "./validation";

/*
 * Servicios y presupuestos (#49). Solo admin: guard en servidor (RN-05),
 * is_admin() en cada RPC y RLS. Todas las escrituras van por RPC (DATABASE §4):
 * el cambio y su registro en activity_logs, en una transacción.
 */

type Values<F extends string> = Partial<Record<F, string>>;

export type FormState<F extends string> = {
  status: "idle" | "error" | "success";
  message: string | null;
  fieldErrors: Partial<Record<F, string>>;
  /* Lo enviado, para no perderlo si hay error. */
  values: Values<F>;
};

export type ServiceFormState = FormState<ServiceField>;
export type QuoteFormState = FormState<QuoteField>;
export type WorkOrderLinesState = FormState<WorkOrderLinesField>;
export type AcceptQuoteState = FormState<WorkOrderField> & { workOrder?: { id: string; code: string } };
export type BillingActionState = { status: "idle" | "error" | "success"; message: string | null };

const INVALID = "Solicitud no válida.";
const CHECK_FIELDS = "Revisa los campos marcados.";

function readValues<F extends string>(formData: FormData, fields: readonly F[]): Values<F> {
  const values: Values<F> = {};
  for (const field of fields) {
    const raw = formData.get(field);
    values[field] = typeof raw === "string" ? raw : "";
  }
  return values;
}

function fieldErrorsFrom<F extends string>(issues: { path: PropertyKey[]; message: string }[]) {
  const fieldErrors: Partial<Record<F, string>> = {};
  for (const issue of issues) {
    const field = issue.path[0] as F;
    fieldErrors[field] ??= issue.message;
  }
  return fieldErrors;
}

function revalidateServices() {
  revalidatePath("/activity/services");
  revalidatePath("/activity/quotes");
  revalidatePath("/activity");
}

function revalidateQuotes() {
  revalidatePath("/activity/quotes");
  revalidatePath("/activity");
}

/* ------------------------------------------------------------------ */
/* Servicios (F-SRV-1)                                                 */
/* ------------------------------------------------------------------ */

/* Alta (sin id) o edición (con id) de un servicio. update_service no toca líneas existentes (RN-08). */
export async function saveServiceAction(_prev: ServiceFormState, formData: FormData): Promise<ServiceFormState> {
  await requireRole("admin");
  const values = readValues(formData, SERVICE_FIELDS);
  const rawId = formData.get("id");
  const id = rawId === null || rawId === "" ? null : billingIdSchema.safeParse(rawId);
  if (id && !id.success) return { status: "error", message: INVALID, fieldErrors: {}, values };

  const parsed = serviceSchema.safeParse(values);
  if (!parsed.success) {
    return { status: "error", message: CHECK_FIELDS, fieldErrors: fieldErrorsFrom(parsed.error.issues), values };
  }
  const input = parsed.data;
  const fields = {
    p_name: input.name,
    /* Los tipos generados no marcan los argumentos como nullables, pero la función admite null. */
    p_description: input.description as string,
    p_unit_price_cents: input.price,
    p_vat_rate: input.vat_rate,
  };

  const supabase = await createClient();
  const { error } = id
    ? await supabase.rpc("update_service", { p_id: id.data, ...fields })
    : await supabase.rpc("create_service", fields);
  if (error) {
    logServerError(id ? "services.update" : "services.create", error, id ? { serviceId: id.data } : undefined);
    return {
      status: "error",
      message: billingErrorMessage(error, "No se pudo guardar el servicio. Inténtalo de nuevo."),
      fieldErrors: {},
      values,
    };
  }

  revalidateServices();
  return {
    status: "success",
    message: id ? `Servicio «${input.name}» actualizado.` : `Servicio «${input.name}» creado.`,
    fieldErrors: {},
    values: {},
  };
}

/* Baja lógica y reactivación (RN-06). Un servicio inactivo no se añade a líneas nuevas. */
export async function setServiceActiveAction(
  _prev: BillingActionState,
  formData: FormData,
): Promise<BillingActionState> {
  await requireRole("admin");
  const id = billingIdSchema.safeParse(formData.get("id"));
  const active = formData.get("active");
  const name = String(formData.get("name") ?? "").slice(0, 200);
  if (!id.success || (active !== "true" && active !== "false")) return { status: "error", message: INVALID };
  const isActive = active === "true";

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_service_active", { p_id: id.data, p_active: isActive });
  if (error) {
    logServerError("services.set_active", error, { serviceId: id.data });
    return {
      status: "error",
      message: billingErrorMessage(error, "No se pudo cambiar el estado. Inténtalo de nuevo."),
    };
  }

  revalidateServices();
  return {
    status: "success",
    message: isActive ? `Servicio «${name}» reactivado.` : `Servicio «${name}» desactivado.`,
  };
}

/* ------------------------------------------------------------------ */
/* Presupuestos (F-PRE-1..3)                                           */
/* ------------------------------------------------------------------ */

/* Alta o edición de un borrador. La BD copia nombre, precio e IVA de cada servicio activo (RN-08). */
export async function saveQuoteAction(_prev: QuoteFormState, formData: FormData): Promise<QuoteFormState> {
  await requireRole("admin");
  const values = readValues(formData, QUOTE_FIELDS);
  const rawId = formData.get("id");
  const id = rawId === null || rawId === "" ? null : billingIdSchema.safeParse(rawId);
  if (id && !id.success) return { status: "error", message: INVALID, fieldErrors: {}, values };

  const parsed = quoteSchema.safeParse(values);
  if (!parsed.success) {
    return { status: "error", message: CHECK_FIELDS, fieldErrors: fieldErrorsFrom(parsed.error.issues), values };
  }
  const input = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_quote", {
    /* La función admite p_id y p_notes nulos (los tipos generados no lo marcan). */
    p_id: (id?.data ?? null) as string,
    p_client_id: input.client_id,
    p_notes: input.notes as string,
    p_lines: input.lines,
  });
  const saved = data?.[0];
  if (error || !saved) {
    if (error) logServerError("quotes.save", error, id ? { quoteId: id.data } : undefined);
    return {
      status: "error",
      message: billingErrorMessage(error, "No se pudo guardar el presupuesto. Inténtalo de nuevo."),
      fieldErrors: {},
      values,
    };
  }

  revalidateQuotes();
  return {
    status: "success",
    message: id ? `Presupuesto ${saved.code} guardado.` : `Presupuesto ${saved.code} creado como borrador.`,
    fieldErrors: {},
    values: {},
  };
}

/* Enviar (draft → sent, exige ≥ 1 línea) o rechazar (draft|sent → rejected). */
export async function changeQuoteStatusAction(
  _prev: BillingActionState,
  formData: FormData,
): Promise<BillingActionState> {
  await requireRole("admin");
  const id = billingIdSchema.safeParse(formData.get("id"));
  const intent = formData.get("intent");
  if (!id.success || (intent !== "send" && intent !== "reject")) return { status: "error", message: INVALID };

  const supabase = await createClient();
  const { data: code, error } = await supabase.rpc(intent === "send" ? "send_quote" : "reject_quote", {
    p_id: id.data,
  });
  if (error || !code) {
    if (error) logServerError(`quotes.${intent}`, error, { quoteId: id.data });
    return {
      status: "error",
      message: billingErrorMessage(
        error,
        intent === "send" ? "No se pudo enviar el presupuesto." : "No se pudo rechazar el presupuesto.",
      ),
    };
  }

  revalidateQuotes();
  return {
    status: "success",
    message: intent === "send" ? `Presupuesto ${code} enviado.` : `Presupuesto ${code} rechazado.`,
  };
}

/*
 * Aceptar (F-PRE-3): crea la orden (sin técnico, nace `pending`) con las líneas
 * copiadas y enlaza el presupuesto, todo en una transacción (accept_quote).
 */
export async function acceptQuoteAction(_prev: AcceptQuoteState, formData: FormData): Promise<AcceptQuoteState> {
  await requireRole("admin");
  const values = readValues(formData, WORK_ORDER_UPDATE_FIELDS);
  const id = billingIdSchema.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: INVALID, fieldErrors: {}, values };

  const parsed = workOrderUpdateSchema.safeParse(values);
  if (!parsed.success) {
    return { status: "error", message: CHECK_FIELDS, fieldErrors: fieldErrorsFrom(parsed.error.issues), values };
  }
  const input = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_quote", {
    p_id: id.data,
    p_title: input.title,
    p_description: input.description as string,
    p_priority: input.priority,
    p_type: input.type,
    p_scheduled_start: input.scheduled_start as string,
    p_scheduled_end: input.scheduled_end as string,
  });
  const order = data?.[0];
  if (error || !order) {
    if (error) logServerError("quotes.accept", error, { quoteId: id.data });
    return {
      status: "error",
      message: billingErrorMessage(error, "No se pudo aceptar el presupuesto. Inténtalo de nuevo."),
      fieldErrors: {},
      values,
    };
  }

  revalidateQuotes();
  revalidatePath("/work-orders");
  revalidatePath("/dashboard");
  revalidatePath("/planning");
  return {
    status: "success",
    message: `Presupuesto aceptado. Orden ${order.code} creada sin técnico (pendiente).`,
    fieldErrors: {},
    values: {},
    workOrder: { id: order.work_order_id, code: order.code },
  };
}

/* ------------------------------------------------------------------ */
/* Líneas de servicio de la orden (F-OT-7)                             */
/* ------------------------------------------------------------------ */

/*
 * Reemplaza las líneas de una orden que no esté completed/cancelled
 * (set_work_order_lines: copia congelada del catálogo, RN-08, y log en la
 * misma transacción). La BD lo vuelve a comprobar con el trigger de #56.
 */
export async function setWorkOrderLinesAction(
  _prev: WorkOrderLinesState,
  formData: FormData,
): Promise<WorkOrderLinesState> {
  await requireRole("admin");
  const values = readValues(formData, ["lines"] as const);
  const id = billingIdSchema.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: INVALID, fieldErrors: {}, values };

  const parsed = workOrderLinesSchema.safeParse(values);
  if (!parsed.success) {
    return { status: "error", message: CHECK_FIELDS, fieldErrors: fieldErrorsFrom(parsed.error.issues), values };
  }

  const supabase = await createClient();
  const { data: code, error } = await supabase.rpc("set_work_order_lines", {
    p_id: id.data,
    p_lines: parsed.data.lines,
  });
  if (error || !code) {
    if (error) logServerError("work_orders.set_lines", error, { orderId: id.data });
    /* La RPC rechaza las órdenes cerradas con la regla de estados (SPEC §4) antes que el trigger. */
    const closed = error?.message?.startsWith("SPEC §4: la orden está");
    return {
      status: "error",
      message: closed
        ? BILLING_ERRORS.orderLinesLocked
        : billingErrorMessage(error, "No se pudieron guardar los servicios de la orden. Inténtalo de nuevo."),
      fieldErrors: {},
      values,
    };
  }

  revalidatePath(`/work-orders/${id.data}`);
  revalidatePath("/dashboard");
  revalidatePath("/activity");
  return { status: "success", message: `Servicios de la orden ${code} guardados.`, fieldErrors: {}, values: {} };
}
