import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";

import { logServerError } from "@/lib/errors/log";
import { createAdminClient } from "@/lib/supabase/admin";

/*
 * Límite de peticiones (RN-13; ARCHITECTURE §5.2). Contadores en `rate_limits`
 * mediante la RPC atómica `check_rate_limit`, que solo puede ejecutar la
 * service_role. Las claves llevan email e IP con hash SHA-256, nunca en claro.
 */

export const RATE_LIMITS = {
  loginEmailIp: { limit: 5, windowSeconds: 15 * 60 },
  loginIp: { limit: 20, windowSeconds: 15 * 60 },
  loginEmail: { limit: 30, windowSeconds: 60 * 60 },
  photoUpload: { limit: 10, windowSeconds: 10 * 60 },
  userCreate: { limit: 10, windowSeconds: 60 * 60 },
  mfa: { limit: 5, windowSeconds: 15 * 60 },
} as const;

export type RateLimitResult =
  /* La RPC respondió: `limited` y segundos hasta que caduque la ventana. */
  | { ok: true; limited: boolean; retryAfter: number }
  /* La BD no respondió: cada llamador decide (el login falla de forma cerrada). */
  | { ok: false };

export function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/* Email normalizado como en Supabase Auth (minúsculas, sin espacios). */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/*
 * IP del cliente: primer valor de `x-forwarded-for`, que pone Vercel
 * (Supabase ve la IP de Vercel). En local, sin cabecera, 127.0.0.1.
 */
export async function getClientIp(): Promise<string> {
  const forwarded = (await headers()).get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim().slice(0, 100);
  return first || "127.0.0.1";
}

export const rateLimitKeys = {
  loginEmailIp: (email: string, ip: string) => `login:email-ip:${sha256(`${normalizeEmail(email)}|${ip}`)}`,
  loginIp: (ip: string) => `login:ip:${sha256(ip)}`,
  loginEmail: (email: string) => `login:email:${sha256(normalizeEmail(email))}`,
  photo: (userId: string) => `photo:${userId}`,
  userCreate: (userId: string) => `user-create:${userId}`,
  mfa: (userId: string) => `mfa:${userId}`,
};

/*
 * Consulta (consume: false) o suma un intento (consume: true).
 * Sin consumir: limited = el contador ya llegó al límite.
 * Consumiendo: limited = este intento supera el límite.
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  { consume }: { consume: boolean },
): Promise<RateLimitResult> {
  try {
    const { data, error } = await createAdminClient().rpc("check_rate_limit", {
      p_key: key,
      p_limit: limit,
      p_window_seconds: windowSeconds,
      p_consume: consume,
    });
    const row = data?.[0];
    if (error || !row) {
      logServerError("rate_limit.check", error ?? new Error("check_rate_limit sin resultado"), {
        bucket: bucketOf(key),
      });
      return { ok: false };
    }
    return { ok: true, limited: row.limited, retryAfter: row.retry_after };
  } catch (error) {
    logServerError("rate_limit.check", error, { bucket: bucketOf(key) });
    return { ok: false };
  }
}

/*
 * Devuelve una reserva (resta 1 en la ventana vigente, sin bajar de 0).
 * Lo usa el login cuando el intento no debe contar (éxito o fallo de red de Auth).
 * Devuelve false si la BD no respondió (ya registrado con logServerError).
 */
export async function releaseRateLimit(key: string): Promise<boolean> {
  try {
    const { error } = await createAdminClient().rpc("release_rate_limit", { p_key: key });
    if (error) {
      logServerError("rate_limit.release", error, { bucket: bucketOf(key) });
      return false;
    }
    return true;
  } catch (error) {
    logServerError("rate_limit.release", error, { bucket: bucketOf(key) });
    return false;
  }
}

/* Tipo de contador sin el identificador (p. ej. `login:email-ip`). */
function bucketOf(key: string): string {
  return key.slice(0, key.lastIndexOf(":"));
}

/*
 * Registro de un bloqueo: tipo de contador y referencia corta con hash.
 * Nunca email, IP ni contraseña en claro (los ids de usuario también van con hash).
 */
export function logRateLimited(operation: string, key: string): void {
  logServerError(
    operation,
    { name: "AuthRateLimited", message: "Límite de peticiones superado" },
    { bucket: bucketOf(key), ref: sha256(key).slice(0, 16) },
  );
}

/* Minutos de espera para mostrar (mínimo 1). */
export function retryMinutes(retryAfterSeconds: number): number {
  return Math.max(1, Math.ceil(retryAfterSeconds / 60));
}
