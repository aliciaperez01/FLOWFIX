import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";
import { homeFor, mfaPathFor, type Role } from "./roles";
import { isAuthUnavailable } from "./unavailable";

const SESSION_CHECK_ERROR = "No se pudo comprobar la sesión.";

export type CurrentUser = {
  id: string;
  fullName: string;
  role: Role;
  /* Usuario de demo para evaluación: exento de MFA (RN-14). */
  isDemo: boolean;
  /*
   * RN-14: admin no demo cuya sesión aún no es aal2. Solo puede activar el
   * factor o introducir el código (ARCHITECTURE §5.3).
   */
  mfaPending: boolean;
  /* Tiene un factor TOTP verificado (decide entre /mfa/verify y /mfa/setup). */
  hasVerifiedTotp: boolean;
};

/*
 * Usuario actual con su rol leído en servidor desde `profiles` (RN-05).
 * Nunca se confía en datos del cliente. Devuelve null si no hay sesión
 * válida, no hay perfil o el perfil está dado de baja. Si no se puede comprobar
 * (Supabase caído), lanza: la página de error ofrece reintentar.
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
  if (isAuthUnavailable(authError)) {
    logServerError("auth.get_user", authError);
    throw new Error(SESSION_CHECK_ERROR);
  }
  const authUser = authError ? undefined : auth?.user;
  if (!authUser) return null;

  // El perfil propio se lee también con sesión aal1 (política profiles_select: id = auth.uid()).
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active, is_demo")
    .eq("id", authUser.id)
    .maybeSingle();

  if (profileError) {
    logServerError("auth.get_profile", profileError);
    throw new Error(SESSION_CHECK_ERROR);
  }
  if (!profile || !profile.is_active) return null;

  const hasVerifiedTotp = (authUser.factors ?? []).some(
    (f) => f.factor_type === "totp" && f.status === "verified",
  );

  let mfaPending = false;
  if (profile.role === "admin" && !profile.is_demo) {
    // Nivel del token que getUser() acaba de validar (claim `aal`, firmado por Auth).
    // Si no se puede leer, se trata como pendiente (falla de forma cerrada).
    const { data: aal, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    mfaPending = Boolean(aalError) || aal?.currentLevel !== "aal2";
  }

  return {
    id: profile.id,
    fullName: profile.full_name,
    role: profile.role,
    isDemo: profile.is_demo,
    mfaPending,
    hasVerifiedTotp,
  };
});

/*
 * Guard para layouts, páginas y Server Actions.
 * - Sin usuario → /login.
 * - Admin no demo sin aal2 → /mfa/setup o /mfa/verify (RN-14).
 * - Rol distinto del exigido → al área de su propio rol.
 * Devuelve el usuario para usarlo en la acción.
 */
export async function requireRole(role: Role): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mfaPending) redirect(mfaPathFor(user.hasVerifiedTotp));
  if (user.role !== role) redirect(homeFor(user.role));
  return user;
}

/* Guard para cualquier usuario autenticado (sin rol concreto). */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mfaPending) redirect(mfaPathFor(user.hasVerifiedTotp));
  return user;
}

/*
 * Guard de las pantallas de MFA (RN-14): solo un admin no demo con el segundo
 * factor pendiente. Al resto lo lleva a su sitio.
 */
export async function requireMfaPending(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.mfaPending) redirect(homeFor(user.role));
  return user;
}
