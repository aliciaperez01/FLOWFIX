import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { toIlikeTerm } from "@/lib/validation/clients";
import { compareWorkOrders, type WorkOrderFilters } from "@/lib/validation/work-orders";
import type { WorkOrderPriority, WorkOrderStatus } from "@/types/work-order";
import { zonedMidnightToIso } from "./dates";

export type WorkOrderRow = {
  id: string;
  code: string;
  title: string;
  description: string | null;
  priority: WorkOrderPriority;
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
  "id, code, title, description, priority, status, scheduled_start, scheduled_end, client_id, technician_id, client:clients!inner(name), technician:technicians(profile:profiles!inner(full_name))";

/*
 * Lista de órdenes para el admin (F-OT-3). Guard aquí además de en la página
 * (RN-05); la RLS es la segunda barrera. Los filtros van a la BD; el rango de
 * fechas se aplica sobre `scheduled_start` en la zona de la aplicación, con
 * `to` incluido. Orden final: urgentes primero (§6.3).
 */
export async function listWorkOrders(filters: WorkOrderFilters): Promise<WorkOrderRow[]> {
  await requireRole("admin");
  const supabase = await createClient();

  let query = supabase
    .from("work_orders")
    .select(WORK_ORDER_COLUMNS)
    .order("scheduled_start", { ascending: true, nullsFirst: false })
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
  if (error) throw new Error("No se pudo cargar la lista de órdenes.");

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
  if (clients.error || technicians.error) throw new Error("No se pudieron cargar clientes y técnicos.");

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
