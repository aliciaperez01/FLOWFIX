"use server";

import { redirect } from "next/navigation";

import { classifyDbError } from "@/lib/errors/db";
import {
  RATE_LIMITS,
  checkRateLimit,
  getClientIp,
  logRateLimited,
  rateLimitKeys,
  releaseRateLimit,
} from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { loginSchema } from "@/lib/validation/auth";
import { homeFor, mfaPathFor } from "./roles";

export type LoginState = { error: string | null; email: string };

/* Mensaje único: no revela si el email existe (CA-3). */
const GENERIC_ERROR = "Email o contraseña incorrectos.";
/* RN-13: idéntico exista o no el email. */
const TOO_MANY_ATTEMPTS = "Demasiados intentos. Espera unos minutos.";

/* Los tres contadores de login fallido (RN-13): email + IP, IP y email. */
function loginLimits(email: string, ip: string) {
  return [
    { key: rateLimitKeys.loginEmailIp(email, ip), ...RATE_LIMITS.loginEmailIp },
    { key: rateLimitKeys.loginIp(ip), ...RATE_LIMITS.loginIp },
    { key: rateLimitKeys.loginEmail(email), ...RATE_LIMITS.loginEmail },
  ];
}

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const email = typeof formData.get("email") === "string" ? String(formData.get("email")) : "";
  if (!parsed.success) return { error: GENERIC_ERROR, email };

  /*
   * RN-13 (ARCHITECTURE §5.2): cada intento reserva de forma atómica un hueco en
   * los tres contadores antes de llamar a Supabase (sin TOCTOU ante ráfagas).
   * Si la BD no responde, falla de forma cerrada con el error genérico.
   * Un intento bloqueado no se devuelve.
   */
  const limits = loginLimits(parsed.data.email, await getClientIp());
  const checks = await Promise.all(
    limits.map((l) => checkRateLimit(l.key, l.limit, l.windowSeconds, { consume: true })),
  );
  if (checks.some((c) => !c.ok)) return { error: GENERIC_ERROR, email };
  const blocked = limits.find((_, i) => {
    const check = checks[i];
    return check.ok && check.limited;
  });
  if (blocked) {
    logRateLimited("auth.login.rate_limited", blocked.key);
    return { error: TOO_MANY_ATTEMPTS, email };
  }

  /* Solo cuentan los fallos de credenciales: éxito o fallo de red devuelven la reserva.
   * releaseRateLimit registra por sí mismo si falla; no rompe el login. */
  const release = () => Promise.all(limits.map((l) => releaseRateLimit(l.key)));

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    if (classifyDbError(error) === "network") await release();
    return { error: GENERIC_ERROR, email };
  }
  await release();

  // El rol sale de `profiles`, nunca del formulario ni de los metadatos del usuario.
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active, is_demo")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    return { error: GENERIC_ERROR, email };
  }

  // RN-14: tras la contraseña la sesión es aal1; un admin no demo pasa por el segundo factor.
  if (profile.role === "admin" && !profile.is_demo) {
    const hasVerifiedTotp = (data.user.factors ?? []).some(
      (f) => f.factor_type === "totp" && f.status === "verified",
    );
    redirect(mfaPathFor(hasVerifiedTotp));
  }

  redirect(homeFor(profile.role));
}

/* Cierra la sesión en Supabase (invalida el refresh token) y vuelve a /login (CA-5). */
export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
