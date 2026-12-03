import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/supabase";
import { matchesUserQuery, matchesUserStatus, type UserFilters } from "@/lib/validation/users";

export type UserRow = Database["public"]["Functions"]["list_users"]["Returns"][number];

/*
 * Lista de usuarios para el admin (F-USR-1). El email vive en auth.users, así
 * que se lee con la RPC `list_users` (comprueba is_admin en la BD). Guard aquí
 * además de en la página (RN-05). Estado y búsqueda se filtran en el servidor.
 */
export async function listUsers(filters: UserFilters): Promise<UserRow[]> {
  await requireRole("admin");
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("list_users");
  if (error) {
    logServerError("users.list", error);
    throw new Error("No se pudo cargar la lista de usuarios.");
  }

  return data
    .filter((user) => matchesUserStatus(user, filters.status) && matchesUserQuery(user, filters.q))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "es"));
}
