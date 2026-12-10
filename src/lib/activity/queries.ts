import "server-only";

import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";
import { zonedMidnightToIso } from "@/lib/work-orders/dates";
import { ACTIVITY_PAGE_SIZE, type ActivityFilters } from "./filters";
import { labelFromDetails, summarizeActivity, technicianIdsIn } from "./summary";

export type ActivityRow = {
  id: string;
  created_at: string;
  actor_name: string;
  action: string;
  entity_type: string;
  entity_id: string;
  /* Nombre o código actual del elemento (o el guardado en el registro). */
  entity_label: string | null;
  /* Solo órdenes: tienen página de detalle. */
  entity_href: string | null;
  summary: string | null;
};

export type ActivityPage = {
  rows: ActivityRow[];
  total: number;
  page: number;
  pageCount: number;
};

export type ActivityActorOption = { id: string; name: string; is_active: boolean };

const LOAD_ERROR = "No se pudo cargar el registro de actividad.";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/* Nombres actuales de los elementos de la página (una consulta por tipo, solo los ids presentes). */
async function resolveLabels(
  supabase: Supabase,
  ids: Record<"client" | "technician" | "work_order" | "profile", string[]>,
) {
  const none = Promise.resolve({ data: [], error: null });
  const [clients, technicians, orders, profiles] = await Promise.all([
    ids.client.length ? supabase.from("clients").select("id, name").in("id", ids.client) : none,
    ids.technician.length
      ? supabase.from("technicians").select("id, profile:profiles(full_name)").in("id", ids.technician)
      : none,
    ids.work_order.length
      ? supabase.from("work_orders").select("id, code, title").in("id", ids.work_order)
      : none,
    ids.profile.length ? supabase.from("profiles").select("id, full_name").in("id", ids.profile) : none,
  ]);
  const error = clients.error ?? technicians.error ?? orders.error ?? profiles.error;
  if (error) {
    logServerError("activity.labels", error);
    throw new Error(LOAD_ERROR);
  }

  const labels = new Map<string, string>();
  const technicianNames = new Map<string, string>();
  for (const c of (clients.data ?? []) as { id: string; name: string }[]) labels.set(`client:${c.id}`, c.name);
  for (const t of (technicians.data ?? []) as { id: string; profile: { full_name: string } | null }[]) {
    if (t.profile) {
      labels.set(`technician:${t.id}`, t.profile.full_name);
      technicianNames.set(t.id, t.profile.full_name);
    }
  }
  for (const o of (orders.data ?? []) as { id: string; code: string; title: string }[]) {
    labels.set(`work_order:${o.id}`, `${o.code} · ${o.title}`);
  }
  for (const p of (profiles.data ?? []) as { id: string; full_name: string }[]) {
    labels.set(`profile:${p.id}`, p.full_name);
  }
  return { labels, technicianNames };
}

/* Total de registros con los filtros (sin filas), para acotar una página fuera de rango. */
async function countActivity(
  supabase: Awaited<ReturnType<typeof createClient>>,
  filters: ActivityFilters,
): Promise<number> {
  let query = supabase.from("activity_logs").select("id", { count: "exact", head: true });
  if (filters.type !== "all") query = query.eq("entity_type", filters.type);
  if (filters.actor !== "all") query = query.eq("actor_id", filters.actor);
  if (filters.from) query = query.gte("created_at", zonedMidnightToIso(filters.from));
  if (filters.to) query = query.lt("created_at", zonedMidnightToIso(filters.to, 1));
  const { error, count } = await query;
  if (error) {
    logServerError("activity.count", error);
    throw new Error(LOAD_ERROR);
  }
  return count ?? 0;
}

/*
 * Registro de actividad (F-ACT-1), de más reciente a más antiguo, paginado
 * (10, lista compacta #48) y filtrado en la BD. Guard aquí además de en la
 * página (RN-05); la RLS (solo lectura del admin) es la segunda barrera.
 * Fechas: días en Europe/Madrid,
 * `to` incluido. `details` nunca se envía al cliente: solo su resumen.
 */
export async function listActivity(filters: ActivityFilters): Promise<ActivityPage> {
  await requireRole("admin");
  const supabase = await createClient();

  const pageQuery = (page: number) => {
    const from = (page - 1) * ACTIVITY_PAGE_SIZE;
    let query = supabase
      .from("activity_logs")
      .select("id, created_at, action, entity_type, entity_id, details, actor:profiles(full_name)", {
        count: "exact",
      })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + ACTIVITY_PAGE_SIZE - 1);

    if (filters.type !== "all") query = query.eq("entity_type", filters.type);
    if (filters.actor !== "all") query = query.eq("actor_id", filters.actor);
    if (filters.from) query = query.gte("created_at", zonedMidnightToIso(filters.from));
    if (filters.to) query = query.lt("created_at", zonedMidnightToIso(filters.to, 1));
    return query;
  };

  let page = filters.page;
  let { data, error, count } = await pageQuery(page);
  // Página más allá del final (p. ej. ?page=999): PostgREST responde 416 (PGRST103) sin total.
  // Se acota a la última página válida (o a la 1 si no hay resultados) y se vuelve a pedir,
  // para mostrar el total real.
  if (error?.code === "PGRST103" && page > 1) {
    const total = await countActivity(supabase, filters);
    page = Math.max(1, Math.ceil(total / ACTIVITY_PAGE_SIZE));
    ({ data, error, count } = await pageQuery(page));
  }
  if (error && error.code !== "PGRST103") {
    logServerError("activity.list", error);
    throw new Error(LOAD_ERROR);
  }
  const logs = data ?? [];
  const total = count ?? 0;

  const ids = { client: [] as string[], technician: [] as string[], work_order: [] as string[], profile: [] as string[] };
  for (const log of logs) {
    if (log.entity_type in ids) ids[log.entity_type as keyof typeof ids].push(log.entity_id);
    ids.technician.push(...technicianIdsIn(log.details));
  }
  for (const key of Object.keys(ids) as (keyof typeof ids)[]) ids[key] = [...new Set(ids[key])];
  const { labels, technicianNames } = await resolveLabels(supabase, ids);

  const rows = logs.map((log) => ({
    id: log.id,
    created_at: log.created_at,
    actor_name: log.actor?.full_name ?? "Usuario desconocido",
    action: log.action,
    entity_type: log.entity_type,
    entity_id: log.entity_id,
    entity_label: labels.get(`${log.entity_type}:${log.entity_id}`) ?? labelFromDetails(log.details),
    entity_href: log.entity_type === "work_order" ? `/work-orders/${log.entity_id}` : null,
    summary: summarizeActivity(log.action, log.entity_type, log.details, (id) => technicianNames.get(id) ?? null),
  }));

  return {
    rows,
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / ACTIVITY_PAGE_SIZE)),
  };
}

/* Personas para el filtro (admins y técnicos, también los bloqueados: su actividad sigue ahí). */
export async function listActivityActors(): Promise<ActivityActorOption[]> {
  await requireRole("admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, is_active")
    .order("full_name")
    .limit(1000);
  if (error) {
    logServerError("activity.actors", error);
    throw new Error(LOAD_ERROR);
  }
  return data.map((p) => ({ id: p.id, name: p.full_name, is_active: p.is_active }));
}
