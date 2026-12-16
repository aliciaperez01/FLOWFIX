"use server";

import { redirect } from "next/navigation";

import { classifyDbError } from "@/lib/errors/db";
import { logServerError } from "@/lib/errors/log";
import {
  RATE_LIMITS,
  checkRateLimit,
  logRateLimited,
  rateLimitKeys,
  releaseRateLimit,
  retryMinutes,
} from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { mfaCodeSchema, mfaSetupSchema } from "@/lib/validation/auth";
import { homeFor } from "./roles";
import { requireMfaPending } from "./session";

export type MfaState = { error: string | null };

const INVALID_CODE = "El código no es válido. Revisa la app de autenticación e inténtalo de nuevo.";
const GENERIC_ERROR = "No se ha podido comprobar el código. Inténtalo de nuevo.";
const EXPIRED_SETUP = "La activación ha caducado. Recarga la página para obtener un código QR nuevo.";

/*
 * Comprueba un código TOTP contra un factor del usuario (RN-14, ARCHITECTURE §5.3).
 * Límite RN-13: cada intento reserva un hueco en `mfa:<user_id>` (5 en 15 min);
 * solo se queda consumido si el código es erróneo. Si la BD del límite no
 * responde, falla de forma cerrada. Con éxito la sesión pasa a aal2.
 */
async function verifyCode(userId: string, factorId: string, code: string): Promise<MfaState> {
  const { limit, windowSeconds } = RATE_LIMITS.mfa;
  const key = rateLimitKeys.mfa(userId);
  const check = await checkRateLimit(key, limit, windowSeconds, { consume: true });
  if (!check.ok) return { error: GENERIC_ERROR };
  if (check.limited) {
    logRateLimited("auth.mfa.rate_limited", key);
    return {
      error: `Demasiados intentos. Espera ${retryMinutes(check.retryAfter)} min y vuelve a probar.`,
    };
  }

  const supabase = await createClient();
  const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId });
  if (challengeError || !challenge) {
    // No es un fallo de código: no cuenta.
    await releaseRateLimit(key);
    logServerError("auth.mfa.challenge", challengeError ?? new Error("challenge sin datos"));
    return { error: GENERIC_ERROR };
  }

  const { error: verifyError } = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challenge.id,
    code,
  });
  if (verifyError) {
    if (classifyDbError(verifyError) === "network") {
      await releaseRateLimit(key);
      return { error: GENERIC_ERROR };
    }
    return { error: INVALID_CODE };
  }

  await releaseRateLimit(key);
  redirect(homeFor("admin"));
}

/* /mfa/verify: el factor se toma en servidor (el TOTP verificado del usuario). */
export async function verifyMfa(_prev: MfaState, formData: FormData): Promise<MfaState> {
  const user = await requireMfaPending();
  const parsed = mfaCodeSchema.safeParse({ code: formData.get("code") });
  if (!parsed.success) return { error: "Introduce los 6 dígitos del código." };

  const supabase = await createClient();
  const { data: factors, error } = await supabase.auth.mfa.listFactors();
  if (error) {
    logServerError("auth.mfa.list_factors", error);
    return { error: GENERIC_ERROR };
  }
  const factor = factors.totp[0];
  if (!factor) redirect("/mfa/setup");

  return verifyCode(user.id, factor.id, parsed.data.code);
}

/*
 * /mfa/setup: confirma el factor recién creado. El id llega del formulario,
 * así que se comprueba que es un TOTP sin verificar del propio usuario.
 */
export async function confirmMfaSetup(_prev: MfaState, formData: FormData): Promise<MfaState> {
  const user = await requireMfaPending();
  if (user.hasVerifiedTotp) redirect("/mfa/verify");

  const parsed = mfaSetupSchema.safeParse({
    code: formData.get("code"),
    factorId: formData.get("factorId"),
  });
  if (!parsed.success) {
    const badFactor = parsed.error.issues.some((i) => i.path[0] === "factorId");
    return { error: badFactor ? EXPIRED_SETUP : "Introduce los 6 dígitos del código." };
  }

  const supabase = await createClient();
  const { data: factors, error } = await supabase.auth.mfa.listFactors();
  if (error) {
    logServerError("auth.mfa.list_factors", error);
    return { error: GENERIC_ERROR };
  }
  const own = factors.all.some(
    (f) => f.id === parsed.data.factorId && f.factor_type === "totp" && f.status === "unverified",
  );
  if (!own) return { error: EXPIRED_SETUP };

  return verifyCode(user.id, parsed.data.factorId, parsed.data.code);
}
