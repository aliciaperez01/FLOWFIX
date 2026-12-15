import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/supabase";
import { totalAmounts, type BillingAmounts } from "./money";
import { MAX_QUOTE_LINES, billingIdSchema, type QuoteFilters, type QuoteStatus, type ServiceStatusFilter } from "./validation";

export type ServiceRow = Database["public"]["Tables"]["services"]["Row"];

export type QuoteLineRow = {
  id: string;
  service_id: string;
  description: string;
  quantity: number;
  unit_price_cents: number;
  vat_rate: number;
  position: number;
};

export type QuoteRow = {
  id: string;
  code: string;
  status: QuoteStatus;
  notes: string | null;
  client_id: string;
  client_name: string;
  created_at: string;
  sent_at: string | null;
  decided_at: string | null;
  work_order: { id: string; code: string } | null;
  lines: QuoteLineRow[];
  amounts: BillingAmounts;
};

export type BillingClientOption = { id: string; name: string; is_active: boolean };

const SERVICE_COLUMNS = "id, name, description, unit_price_cents, vat_rate, is_active, created_at, updated_at";

/*
 * Servicios, presupuestos y clientes para la interfaz (#49). Guard en cada
 * consulta (RN-05): ningún dato de precios se lee sin comprobar el rol; la RLS
 * es la segunda barrera (el técnico no ve ninguna fila, RN-07).
 */

export async function listServices(status: ServiceStatusFilter): Promise<ServiceRow[]> {
  await requireRole("admin");
  const supabase = await createClient();
  let query = supabase.from("services").select(SERVICE_COLUMNS).order("name").limit(500);
  if (status !== "all") query = query.eq("is_active", status === "active");

  const { data, error } = await query;
  if (error) {
    logServerError("services.list", error);
    throw new Error("No se pudo cargar el catálogo de servicios.");
  }
  return data;
}

/* Clientes para el filtro y el editor (el editor solo ofrece los activos, RN-01). */
export async function listBillingClients(): Promise<BillingClientOption[]> {
  await requireRole("admin");
  const supabase = await createClient();
  const { data, error } = await supabase.from("clients").select("id, name, is_active").order("name").limit(1000);
  if (error) {
    logServerError("quotes.clients", error);
    throw new Error("No se pudieron cargar los clientes.");
  }
  return data;
}

const QUOTE_COLUMNS =
  "id, code, status, notes, client_id, created_at, sent_at, decided_at, client:clients!inner(name), work_order:work_orders(id, code), lines:quote_lines(id, service_id, description, quantity, unit_price_cents, vat_rate, position)";

type QuoteQueryRow = Omit<QuoteRow, "client_name" | "work_order" | "lines" | "amounts"> & {
  client: { name: string };
  work_order: { id: string; code: string } | null;
  lines: QuoteLineRow[];
};

/* Líneas por posición y totales con la misma fórmula que la BD (money.ts). */
function toQuoteRow({ client, work_order, lines, ...quote }: QuoteQueryRow): QuoteRow {
  const sorted = [...lines].sort((a, b) => a.position - b.position);
  return {
    ...quote,
    client_name: client.name,
    work_order: work_order ?? null,
    lines: sorted,
    amounts: totalAmounts(sorted),
  };
}

export async function listQuotes(filters: QuoteFilters): Promise<QuoteRow[]> {
  await requireRole("admin");
  const supabase = await createClient();

  let query = supabase
    .from("quotes")
    .select(QUOTE_COLUMNS)
    .order("created_at", { ascending: false })
    .order("code", { ascending: false })
    .limit(500);
  if (filters.status !== "all") query = query.eq("status", filters.status);
  if (filters.client !== "all") query = query.eq("client_id", filters.client);

  const { data, error } = await query;
  if (error) {
    logServerError("quotes.list", error);
    throw new Error("No se pudo cargar la lista de presupuestos.");
  }

  return data.map(toQuoteRow);
}

/* Un presupuesto (vista imprimible, F-PRE-4). Id no válido o inexistente → null (la página da 404). */
export async function getQuote(id: string): Promise<QuoteRow | null> {
  await requireRole("admin");
  const parsed = billingIdSchema.safeParse(id);
  if (!parsed.success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("quotes").select(QUOTE_COLUMNS).eq("id", parsed.data).maybeSingle();
  if (error) {
    logServerError("quotes.get", error);
    throw new Error("No se pudo cargar el presupuesto.");
  }
  return data ? toQuoteRow(data) : null;
}

export type WorkOrderBilling = {
  lines: QuoteLineRow[];
  /* Suma de las líneas de servicio (sin el recargo de fin de semana: ver orderAmounts). */
  amounts: BillingAmounts;
  /* Presupuesto aceptado del que nace la orden (F-PRE-3), si existe. */
  quote: { id: string; code: string } | null;
};

/*
 * Líneas e importe de una orden (F-OT-7). Solo admin (RN-07): el técnico no
 * llega aquí (guard) y la RLS no le devuelve filas. Importes congelados (RN-08).
 */
export async function getWorkOrderBilling(orderId: string): Promise<WorkOrderBilling> {
  await requireRole("admin");
  const id = billingIdSchema.parse(orderId);
  const supabase = await createClient();

  const [lines, quote] = await Promise.all([
    supabase
      .from("work_order_lines")
      .select("id, service_id, description, quantity, unit_price_cents, vat_rate, position")
      .eq("work_order_id", id)
      .order("position")
      .limit(MAX_QUOTE_LINES),
    supabase.from("quotes").select("id, code").eq("work_order_id", id).maybeSingle(),
  ]);
  if (lines.error || quote.error) {
    logServerError("work_orders.billing", (lines.error ?? quote.error)!, { orderId: id });
    throw new Error("No se pudieron cargar los servicios de la orden.");
  }

  return { lines: lines.data, amounts: totalAmounts(lines.data), quote: quote.data ?? null };
}
