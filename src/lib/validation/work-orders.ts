import { z } from "@/lib/validation/zod";

import { zonedLocalToIso } from "@/lib/work-orders/dates";
import {
  WORK_ORDER_PRIORITIES,
  WORK_ORDER_STATUSES,
  WORK_ORDER_TYPES,
  type WorkOrderPriority,
  type WorkOrderStatus,
} from "@/types/work-order";

/* z.guid y no z.uuid: los ids del seed no siguen la variante RFC 4122. */
export const workOrderIdSchema = z.guid();

/*
 * Fecha planificada: valor de `datetime-local` (hora de pared, sin zona) que se
 * interpreta siempre en APP_TIME_ZONE y se guarda en ISO UTC; vacío → null.
 * Un ISO con zona explícita se acepta tal cual.
 */
const optionalDateTime = z
  .string()
  .trim()
  .transform((value, ctx) => {
    if (value === "") return null;
    /* Con zona explícita (ISO con Z u offset) no hay ambigüedad: se respeta. */
    const iso = z.iso.datetime({ offset: true }).safeParse(value).success
      ? new Date(value).toISOString()
      : zonedLocalToIso(value);
    if (!iso) {
      ctx.addIssue({ code: "custom", message: "Escribe una fecha y hora válidas." });
      return z.NEVER;
    }
    return iso;
  });

/* Texto opcional: recorta espacios y guarda null si queda vacío. */
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => (value === "" ? null : value));

/* Id opcional de un <select>: "" → null. */
const optionalId = z
  .union([z.literal(""), z.guid()], { error: "Elige una opción de la lista." })
  .transform((value) => (value === "" ? null : value));

const SCHEDULE_ERROR = "La fecha de fin debe ser posterior a la de inicio.";

/* Datos editables de una orden (F-OT-1). RN-03 se comprueba aquí (UX) y en la BD (CHECK). */
const workOrderFields = {
  title: z
    .string()
    .trim()
    .min(1, "Escribe el título de la orden.")
    .max(200, "El título no puede superar los 200 caracteres."),
  description: optionalText(2000, "La descripción no puede superar los 2000 caracteres."),
  priority: z.enum(WORK_ORDER_PRIORITIES, { error: "Elige una prioridad." }),
  /* Obligatorio (#53): la BD no tiene default. */
  type: z.enum(WORK_ORDER_TYPES, { error: "Elige un tipo de orden." }),
  scheduled_start: optionalDateTime,
  scheduled_end: optionalDateTime,
};

type Schedule = { scheduled_start: string | null; scheduled_end: string | null };
const scheduleIsCoherent = (value: Schedule) =>
  !value.scheduled_start ||
  !value.scheduled_end ||
  new Date(value.scheduled_end) > new Date(value.scheduled_start);

export const workOrderUpdateSchema = z
  .object(workOrderFields)
  .refine(scheduleIsCoherent, { message: SCHEDULE_ERROR, path: ["scheduled_end"] });

/* Alta: además cliente (obligatorio, RN-02) y técnico opcional (si hay, nace `assigned`). */
export const workOrderCreateSchema = z
  .object({
    ...workOrderFields,
    client_id: z.guid({ error: "Elige un cliente." }),
    technician_id: optionalId,
  })
  .refine(scheduleIsCoherent, { message: SCHEDULE_ERROR, path: ["scheduled_end"] });

type WorkOrderCreateInput = z.infer<typeof workOrderCreateSchema>;
export type WorkOrderField = keyof WorkOrderCreateInput;
export const WORK_ORDER_UPDATE_FIELDS = [
  "title",
  "description",
  "priority",
  "type",
  "scheduled_start",
  "scheduled_end",
] as const satisfies readonly WorkOrderField[];
export const WORK_ORDER_CREATE_FIELDS = [
  "client_id",
  ...WORK_ORDER_UPDATE_FIELDS,
  "technician_id",
] as const satisfies readonly WorkOrderField[];

/* Asignar/reasignar (id de técnico) o desasignar (""). */
export const workOrderAssignSchema = z.object({
  id: workOrderIdSchema,
  technician_id: optionalId,
});

/*
 * Consulta de técnicos asignables (F-OT-2, RN-09, #64): franja del formulario
 * (hora de pared de Madrid o ISO; vacío → null), orden que se edita o reasigna
 * (no cuenta dos veces) y técnico elegido (para explicar por qué no es asignable).
 */
export const assignableQuerySchema = z
  .object({
    scheduled_start: optionalDateTime,
    scheduled_end: optionalDateTime,
    exclude_order_id: optionalId,
    technician_id: optionalId,
  })
  .refine(scheduleIsCoherent, { message: SCHEDULE_ERROR, path: ["scheduled_end"] });

export type AssignableQuery = z.input<typeof assignableQuerySchema>;

/* ------------------------------------------------------------------ */
/* Filtros de la lista (F-OT-3): ?q=&status=&priority=&technician=&client=&from=&to= */
/* ------------------------------------------------------------------ */

const WORK_ORDER_STATUS_FILTERS = ["all", ...WORK_ORDER_STATUSES] as const;
const WORK_ORDER_PRIORITY_FILTERS = ["all", ...WORK_ORDER_PRIORITIES] as const;

const optionalDate = z.union([z.literal(""), z.iso.date()]).catch("");

const workOrderFiltersSchema = z.object({
  q: z.string().trim().max(100).catch(""),
  status: z.enum(WORK_ORDER_STATUS_FILTERS).catch("all"),
  priority: z.enum(WORK_ORDER_PRIORITY_FILTERS).catch("all"),
  /* "all", "none" (sin técnico) o id. */
  technician: z.union([z.literal("all"), z.literal("none"), z.guid()]).catch("all"),
  client: z.union([z.literal("all"), z.guid()]).catch("all"),
  from: optionalDate,
  to: optionalDate,
});

export type WorkOrderFilters = z.infer<typeof workOrderFiltersSchema>;

/* searchParams puede traer arrays: se toma el primer valor. */
export function parseWorkOrderFilters(
  params: Record<string, string | string[] | undefined>,
): WorkOrderFilters {
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  return workOrderFiltersSchema.parse({
    q: first(params.q) ?? "",
    status: first(params.status) ?? "all",
    priority: first(params.priority) ?? "all",
    technician: first(params.technician) ?? "all",
    client: first(params.client) ?? "all",
    from: first(params.from) ?? "",
    to: first(params.to) ?? "",
  });
}

type SortableWorkOrder = {
  status: WorkOrderStatus;
  priority: WorkOrderPriority;
  scheduled_start: string | null;
  code: string;
};

const isClosed = (status: WorkOrderStatus) => status === "completed" || status === "cancelled";

/*
 * Orden de las listas de órdenes (§6.3): abiertas primero (urgentes primero y
 * por inicio planificado ascendente) y después las cerradas, de más reciente a
 * más antigua, sin adelantar urgentes. Sin fecha, al final de cada bloque; a
 * igualdad, por código.
 */
export function compareWorkOrders(a: SortableWorkOrder, b: SortableWorkOrder): number {
  const closed = isClosed(a.status);
  if (closed !== isClosed(b.status)) return closed ? 1 : -1;
  if (!closed) {
    const urgent = Number(b.priority === "urgent") - Number(a.priority === "urgent");
    if (urgent !== 0) return urgent;
  }
  if (a.scheduled_start !== b.scheduled_start) {
    if (!a.scheduled_start) return 1;
    if (!b.scheduled_start) return -1;
    const diff = new Date(a.scheduled_start).getTime() - new Date(b.scheduled_start).getTime();
    if (diff !== 0) return closed ? -diff : diff;
  }
  return a.code.localeCompare(b.code);
}

/* ------------------------------------------------------------------ */
/* Vista del técnico (F-OT-4, F-OT-5)                                  */
/* ------------------------------------------------------------------ */

/* Filtro de /my-orders: activas (asignadas y en curso), completadas o todas. */
const MY_ORDERS_VIEWS = ["active", "completed", "all"] as const;
export type MyOrdersView = (typeof MY_ORDERS_VIEWS)[number];

export function parseMyOrdersView(params: Record<string, string | string[] | undefined>): MyOrdersView {
  const raw = Array.isArray(params.view) ? params.view[0] : params.view;
  return z.enum(MY_ORDERS_VIEWS).catch("active").parse(raw ?? "active");
}

/* Completar (RN-02): notas de resolución obligatorias. */
export const workOrderCompleteSchema = z.object({
  id: workOrderIdSchema,
  resolution_notes: z
    .string({ error: "Escribe las notas de resolución." })
    .trim()
    .min(1, "Escribe las notas de resolución.")
    .max(2000, "Las notas no pueden superar los 2000 caracteres."),
});
