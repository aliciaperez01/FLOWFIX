import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { homeFor, type Role } from "./roles";

export type CurrentUser = {
  id: string;
  fullName: string;
  role: Role;
};

/*
 * Usuario actual con su rol leído en servidor desde `profiles` (RN-05).
 * Nunca se confía en datos del cliente. Devuelve null si no hay sesión
 * válida, no hay perfil o el perfil está dado de baja.
 * `cache` de React: una sola lectura por petición.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // La sesión y su caducidad (Date.now en supabase-js) dependen de la petición:
  // nunca se prerenderiza ni se incluye en el prefetch de tiempo de ejecución.
  await connection();
  const supabase = await createClient();
  // getUser() valida el token contra Supabase Auth: detecta sesiones revocadas
  // (cierre de sesión) aunque el JWT aún no haya caducado. getClaims no lo hace.
  const { data: auth, error: authError } = await supabase.auth.getUser();
  const userId = authError ? undefined : auth?.user?.id;
  if (!userId) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active")
    .eq("id", userId)
    .maybeSingle();

  if (!profile || !profile.is_active) return null;
  return { id: profile.id, fullName: profile.full_name, role: profile.role };
});

/*
 * Guard para layouts, páginas y Server Actions.
 * - Sin usuario → /login.
 * - Rol distinto del exigido → al área de su propio rol.
 * Devuelve el usuario para usarlo en la acción.
 */
export async function requireRole(role: Role): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== role) redirect(homeFor(user.role));
  return user;
}

/* Guard para cualquier usuario autenticado (sin rol concreto). */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
