import { cache } from "react";

import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";
import { toIlikeTerm } from "@/lib/validation/clients";
import {
  compareWorkOrders,
  workOrderIdSchema,
  type MyOrdersView,
  type WorkOrderFilters,
} from "@/lib/validation/work-orders";
import type {
  WorkOrderHistoryEntry,
  WorkOrderPriority,
  WorkOrderStatus,
  WorkOrderType,
} from "@/types/work-order";
import { zonedMidnightToIso } from "./dates";

export type WorkOrderRow = {
  id: string;
  code: string;
  title: string;
  description: string | null;
  priority: WorkOrderPriority;
  type: WorkOrderType;
  status: WorkOrderStatus;
  scheduled_start: string | null;
  scheduled_end: string | null;
  client_id: string;
  client_name: string;
  technician_id: string | null;
  technician_name: string | null;
};

export type WorkOrderOption = { id: string; name: string; is_active: boolean };
export type WorkOrderOptions = { clients: WorkOrderOption[]; technicians: WorkOrderOption[] };

const WORK_ORDER_COLUMNS =
  "id, code, title, description, priority, type, status, scheduled_start, scheduled_end, client_id, technician_id, client:clients!inner(name), technician:technicians(profile:profiles!inner(full_name))";

/*
 * Lista de órdenes para el admin (F-OT-3). Guard aquí además de en la página
 * (RN-05); la RLS es la segunda barrera. Los filtros van a la BD; el rango de
 * fechas se aplica sobre `scheduled_start` en la zona de la aplicación, con
 * `to` incluido. La consulta va en descendente para que el límite recorte las
 * más antiguas; el orden visible lo da `compareWorkOrders` (§6.3).
 */
export async function listWorkOrders(filters: WorkOrderFilters): Promise<WorkOrderRow[]> {
  await requireRole("admin");
  const supabase = await createClient();

  let query = supabase
    .from("work_orders")
    .select(WORK_ORDER_COLUMNS)
    .order("scheduled_start", { ascending: false, nullsFirst: true })
    .limit(500);

  if (filters.status !== "all") query = query.eq("status", filters.status);
  if (filters.priority !== "all") query = query.eq("priority", filters.priority);
  if (filters.client !== "all") query = query.eq("client_id", filters.client);
  if (filters.technician === "none") query = query.is("technician_id", null);
  else if (filters.technician !== "all") query = query.eq("technician_id", filters.technician);
  if (filters.from) query = query.gte("scheduled_start", zonedMidnightToIso(filters.from));
  if (filters.to) query = query.lt("scheduled_start", zonedMidnightToIso(filters.to, 1));

  const term = toIlikeTerm(filters.q);
  if (term) {
    const pattern = `"%${term}%"`;
    query = query.or(`code.ilike.${pattern},title.ilike.${pattern}`);
  }

  const { data, error } = await query;
  if (error) {
    logServerError("work_orders.list", error);
    throw new Error("No se pudo cargar la lista de órdenes.");
  }

  return data
    .map(({ client, technician, ...order }) => ({
      ...order,
      client_name: client.name,
      technician_name: technician?.profile.full_name ?? null,
    }))
    .sort(compareWorkOrders);
}

/*
 * Clientes y técnicos para filtros y formularios. Incluye los inactivos (para
 * filtrar órdenes antiguas); los formularios solo ofrecen los activos (RN-01).
 */
export async function listWorkOrderOptions(): Promise<WorkOrderOptions> {
  await requireRole("admin");
  const supabase = await createClient();

  const [clients, technicians] = await Promise.all([
    supabase.from("clients").select("id, name, is_active").order("name").limit(1000),
    supabase
      .from("technicians")
      .select("id, is_active, profile:profiles!inner(full_name, is_active)")
      .limit(1000),
  ]);
  if (clients.error || technicians.error) {
    logServerError("work_orders.options", clients.error ?? technicians.error);
    throw new Error("No se pudieron cargar clientes y técnicos.");
  }

  return {
    clients: clients.data,
    technicians: technicians.data
      .map(({ id, is_active, profile }) => ({
        id,
        name: profile.full_name,
        /* Asignable solo si la ficha y el acceso están activos (RN-01, F-USR-3). */
        is_active: is_active && profile.is_active,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "es")),
  };
}

/* ------------------------------------------------------------------ */
/* Vista del técnico (F-OT-4)                                          */
/* ------------------------------------------------------------------ */

export type MyWorkOrderRow = Pick<
  WorkOrderRow,
  "id" | "code" | "title" | "priority" | "status" | "scheduled_start" | "scheduled_end" | "client_name"
> & { client_address: string | null };

export type MyWorkOrderDetail = MyWorkOrderRow & {
  description: string | null;
  client_phone: string | null;
  started_at: string | null;
  completed_at: string | null;
  resolution_notes: string | null;
};

const MY_ORDERS_STATUSES: Record<MyOrdersView, WorkOrderStatus[] | null> = {
  active: ["assigned", "in_progress"],
  completed: ["completed"],
  all: null,
};

/*
 * Órdenes del técnico actual (F-OT-4). Guard aquí y filtro explícito por su
 * perfil (`technicians.profile_id`), además de la RLS (RN-05). Límite y orden
 * visible, como en `listWorkOrders` (§6.3).
 */
export async function listMyWorkOrders(view: MyOrdersView): Promise<MyWorkOrderRow[]> {
  const user = await requireRole("technician");
  const supabase = await createClient();

  let query = supabase
    .from("work_orders")
    .select(
      "id, code, title, priority, status, scheduled_start, scheduled_end, client:clients!inner(name, address), technician:technicians!inner(profile_id)",
    )
    .eq("technician.profile_id", user.id)
    .order("scheduled_start", { ascending: false, nullsFirst: true })
    .limit(500);

  const statuses = MY_ORDERS_STATUSES[view];
  if (statuses) query = query.in("status", statuses);

  const { data, error } = await query;
  if (error) {
    logServerError("work_orders.list_mine", error);
    throw new Error("No se pudieron cargar tus órdenes.");
  }

  return data
    .map((order) => ({
      id: order.id,
      code: order.code,
      title: order.title,
      priority: order.priority,
      status: order.status,
      scheduled_start: order.scheduled_start,
      scheduled_end: order.scheduled_end,
      client_name: order.client.name,
      client_address: order.client.address,
    }))
    .sort(compareWorkOrders);
}

/*
 * Detalle de una orden propia (F-OT-4). null si el id no es válido, no existe
 * o no es del técnico: la página responde 404 sin datos (RN-05).
 * `cache`: una sola lectura por petición (página y metadatos).
 */
export const getMyWorkOrder = cache(async (id: string): Promise<MyWorkOrderDetail | null> => {
  const user = await requireRole("technician");
  const parsed = workOrderIdSchema.safeParse(id);
  if (!parsed.success) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_orders")
    .select(
      "id, code, title, description, priority, status, scheduled_start, scheduled_end, started_at, completed_at, resolution_notes, client:clients!inner(name, address, phone), technician:technicians!inner(profile_id)",
    )
    .eq("id", parsed.data)
    .eq("technician.profile_id", user.id)
    .maybeSingle();
  if (error) {
    logServerError("work_orders.get_mine", error, { orderId: parsed.data });
    throw new Error("No se pudo cargar la orden.");
  }
  if (!data) return null;

  return {
    id: data.id,
    code: data.code,
    title: data.title,
    description: data.description,
    priority: data.priority,
    status: data.status,
    scheduled_start: data.scheduled_start,
    scheduled_end: data.scheduled_end,
    started_at: data.started_at,
    completed_at: data.completed_at,
    resolution_notes: data.resolution_notes,
    client_name: data.client.name,
    client_address: data.client.address,
    client_phone: data.client.phone,
  };
});

/* ------------------------------------------------------------------ */
/* Detalle del admin e historial (F-OT-6)                              */
/* ------------------------------------------------------------------ */

export type WorkOrderDetail = WorkOrderRow & {
  client_address: string | null;
  client_phone: string | null;
  started_at: string | null;
  completed_at: string | null;
  resolution_notes: string | null;
};

/*
 * Cualquier orden para el admin (F-OT-6). null si el id no es válido o no
 * existe: la página responde 404. `cache`: una lectura por petición.
 */
export const getWorkOrder = cache(async (id: string): Promise<WorkOrderDetail | null> => {
  await requireRole("admin");
  const parsed = workOrderIdSchema.safeParse(id);
  if (!parsed.success) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_orders")
    .select(
      "id, code, title, description, priority, type, status, scheduled_start, scheduled_end, started_at, completed_at, resolution_notes, client_id, technician_id, client:clients!inner(name, address, phone), technician:technicians(profile:profiles!inner(full_name))",
    )
    .eq("id", parsed.data)
    .maybeSingle();
  if (error) {
    logServerError("work_orders.get", error, { orderId: parsed.data });
    throw new Error("No se pudo cargar la orden.");
  }
  if (!data) return null;

  const { client, technician, ...order } = data;
  return {
    ...order,
    client_name: client.name,
    client_address: client.address,
    client_phone: client.phone,
    technician_name: technician?.profile.full_name ?? null,
  };
});

const HISTORY_ERROR = "No se pudo cargar el historial de la orden.";

/*
 * Historial de una orden para el admin (F-OT-6), de la más antigua a la más
 * reciente, con los nombres reales de técnicos y autor.
 */
export async function listWorkOrderHistory(orderId: string): Promise<WorkOrderHistoryEntry[]> {
  await requireRole("admin");
  const parsed = workOrderIdSchema.safeParse(orderId);
  if (!parsed.success) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_order_history")
    .select(
      "id, created_at, from_status, to_status, from_technician_id, to_technician_id, note, author:profiles!work_order_history_changed_by_fkey(full_name), from_technician:technicians!work_order_history_from_technician_id_fkey(profile:profiles!inner(full_name)), to_technician:technicians!work_order_history_to_technician_id_fkey(profile:profiles!inner(full_name))",
    )
    .eq("work_order_id", parsed.data)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(500);
  if (error) {
    logServerError("work_orders.history", error, { orderId: parsed.data });
    throw new Error(HISTORY_ERROR);
  }

  return data.map((row) => ({
    id: row.id,
    created_at: row.created_at,
    from_status: row.from_status,
    to_status: row.to_status,
    technician_changed: row.from_technician_id !== row.to_technician_id,
    from_technician: row.from_technician?.profile.full_name ?? null,
    to_technician: row.to_technician?.profile.full_name ?? null,
    author: row.author.full_name,
    note: row.note,
  }));
}

/*
 * Historial de una orden propia para el técnico (F-OT-6) mediante la RPC
 * `list_my_work_order_history` (DATABASE §4): ve el nombre de los técnicos,
 * no otros perfiles; el autor es «Tú» o «Administración». null si el id no es
 * válido o la orden no es suya ahora (42501) → la página responde 404.
 */
export async function listMyWorkOrderHistory(
  orderId: string,
): Promise<WorkOrderHistoryEntry[] | null> {
  await requireRole("technician");
  const parsed = workOrderIdSchema.safeParse(orderId);
  if (!parsed.success) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_my_work_order_history", {
    p_work_order_id: parsed.data,
  });
  if (error?.code === "42501") return null;
  if (error) {
    logServerError("work_orders.history_mine", error, { orderId: parsed.data });
    throw new Error(HISTORY_ERROR);
  }

  return data.map((row) => {
    const from = row.from_technician_name ?? null;
    const to = row.to_technician_name ?? null;
    return {
      id: row.id,
      created_at: row.created_at,
      from_status: row.from_status ?? null,
      to_status: row.to_status,
      technician_changed: row.technician_changed,
      from_technician: from,
      to_technician: to,
      author: row.changed_by_self ? "Tú" : "Administración",
      note: row.note ?? null,
    };
  });
}
