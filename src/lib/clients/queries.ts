import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";
import { toIlikeTerm, type ClientFilters } from "@/lib/validation/clients";
import type { Database } from "@/types/supabase";

export type ClientRow = Database["public"]["Tables"]["clients"]["Row"];

const CLIENT_COLUMNS =
  "id, name, tax_id, contact_name, email, phone, address, is_active, created_at, updated_at";

/*
 * Lista de clientes para el admin (F-CLI-1). El guard va aquí y no solo en la
 * página: ningún acceso a datos protegidos se hace sin comprobar el rol (RN-05).
 * La RLS es la segunda barrera.
 */
export async function listClients(filters: ClientFilters): Promise<ClientRow[]> {
  await requireRole("admin");
  const supabase = await createClient();

  let query = supabase.from("clients").select(CLIENT_COLUMNS).order("name").limit(500);

  if (filters.status !== "all") query = query.eq("is_active", filters.status === "active");

  const term = toIlikeTerm(filters.q);
  if (term) {
    const pattern = `"%${term}%"`;
    query = query.or(`name.ilike.${pattern},tax_id.ilike.${pattern},email.ilike.${pattern}`);
  }

  const { data, error } = await query;
  if (error) {
    logServerError("clients.list", error);
    throw new Error("No se pudo cargar la lista de clientes.");
  }
  return data;
}
