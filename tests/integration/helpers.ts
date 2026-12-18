// Helpers de integración contra Supabase local (no usar contra producción).
// Las URL y claves se leen en tiempo de ejecución de `npx supabase status -o env`;
// no se escriben en ningún archivo.
import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { SEED_ADMIN_TOTP_SECRET, totp } from "../totp";
import { withTotpLock } from "./totp-lock";

type LocalEnv = { url: string; anonKey: string; serviceKey: string };

let cached: LocalEnv | undefined;

export function localEnv(): LocalEnv {
  if (cached) return cached;
  const out = execSync("npx supabase status -o env", {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const vars: Record<string, string> = {};
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
    if (m) vars[m[1]] = m[2];
  }
  const url = vars.API_URL;
  const anonKey = vars.ANON_KEY ?? vars.PUBLISHABLE_KEY;
  const serviceKey = vars.SERVICE_ROLE_KEY ?? vars.SECRET_KEY;
  if (!url || !anonKey || !serviceKey) {
    throw new Error("Supabase local no está en marcha (npx supabase start)");
  }
  cached = { url, anonKey, serviceKey };
  return cached;
}

const noPersist = { auth: { persistSession: false, autoRefreshToken: false } };

export function anonClient(): SupabaseClient {
  const { url, anonKey } = localEnv();
  return createClient(url, anonKey, noPersist);
}

/** Solo para preparar datos que la API no permite (crear usuarios de auth, probar FK). */
export function serviceClient(): SupabaseClient {
  const { url, serviceKey } = localEnv();
  return createClient(url, serviceKey, noPersist);
}

export const SEED_PASSWORD = "flow-dev-123";
const SEED_ADMIN_EMAIL = "admin@flow.local"; // único usuario del seed con TOTP

/*
 * Sesión con contraseña. RN-14 (#101): si el usuario tiene un factor TOTP verificado, completa el
 * segundo paso (sesión aal2) con su secreto (por defecto, el del admin del seed). `aal1: true` deja
 * la sesión solo con contraseña. Los logins con TOTP del mismo usuario van de uno en uno (#121).
 */
export async function signIn(
  email: string,
  password = SEED_PASSWORD,
  opts: { aal1?: boolean; totpSecret?: string } = {},
): Promise<SupabaseClient> {
  const usesTotp = !opts.aal1 && (email === SEED_ADMIN_EMAIL || opts.totpSecret !== undefined);
  return usesTotp
    ? withTotpLock(email, () => signInUnlocked(email, password, opts))
    : signInUnlocked(email, password, opts);
}

async function signInUnlocked(
  email: string,
  password: string,
  opts: { aal1?: boolean; totpSecret?: string },
): Promise<SupabaseClient> {
  // Supabase Auth, al verificar un factor, invalida las sesiones aal1 del mismo usuario: si otro
  // archivo en paralelo completa su MFA entre nuestra contraseña y nuestro código, se repite el login.
  let lastError = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const client = anonClient();
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) {
      // 5xx transitorio de Auth con logins simultáneos del mismo usuario; credenciales malas (4xx) fallan ya.
      if ((error.status ?? 0) < 500) throw new Error(`login ${email}: ${error.message}`);
      lastError = error.message;
      await new Promise((r) => setTimeout(r, 100 + Math.random() * 400));
      continue;
    }
    if (opts.aal1) return client;
    const { data: factors, error: factorsError } = await client.auth.mfa.listFactors();
    const factor = factors?.totp[0];
    if (!factorsError && !factor) return client;
    if (factor) {
      const code = totp(opts.totpSecret ?? SEED_ADMIN_TOTP_SECRET);
      const { error: mfaError } = await client.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
      if (!mfaError) return client;
      lastError = mfaError.message;
    } else {
      lastError = factorsError!.message;
    }
    await new Promise((r) => setTimeout(r, 100 + Math.random() * 400));
  }
  throw new Error(`login/mfa ${email}: ${lastError}`);
}

/* Activa un factor TOTP en una sesión aal1 (como /mfa/setup) y deja la sesión en aal2. Devuelve el secreto. */
export async function enrollTotp(client: SupabaseClient): Promise<string> {
  const { data, error } = await client.auth.mfa.enroll({ factorType: "totp" });
  if (error || !data) throw new Error(`enroll: ${error?.message}`);
  const { error: verifyError } = await client.auth.mfa.challengeAndVerify({
    factorId: data.id,
    code: totp(data.totp.secret),
  });
  if (verifyError) throw new Error(`verify enroll: ${verifyError.message}`);
  return data.totp.secret;
}

export const SEED = {
  adminProfile: "00000000-0000-4000-a000-000000000001",
  tech1: "00000000-0000-4000-b000-000000000001",
  tech2: "00000000-0000-4000-b000-000000000002",
  tech2CompletedOrder: "00000000-0000-4000-d000-000000000004",
};

export function isoAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

export function isoAhead(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

/*
 * Franja de 1 h dentro del turno de mañana (07:00–15:00 Madrid, lunes a viernes) de los técnicos
 * 1–6 del seed (RN-09, #64). Cada llamada da la siguiente hora libre (7 por día, 35 h por semana,
 * por debajo del límite de 40 h) en una semana lejana elegida al azar por archivo, así los
 * archivos que corren en paralelo no se pisan y la fecha no depende de la hora del día.
 * `local` = hora de pared para los formularios (datetime-local); `start`/`end` = ISO UTC.
 */
const SLOT_BASE_MONDAY = Date.UTC(2040, 0, 2); // lunes
const slotWeek = 1 + Math.floor(Math.random() * 3000);
let slotIndex = 0;

export type ShiftSlot = { start: string; end: string; localStart: string; localEnd: string };

export function shiftSlot(): ShiftSlot {
  const i = slotIndex++;
  const dayInWeek = Math.floor(i / 7) % 5;
  const week = slotWeek + Math.floor(i / 35);
  const hour = 7 + (i % 7);
  const day = new Date(SLOT_BASE_MONDAY + (week * 7 + dayInWeek) * 86_400_000).toISOString().slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, "0");
  const localStart = `${day}T${pad(hour)}:00`;
  const localEnd = `${day}T${pad(hour + 1)}:00`;
  return { start: madridToIso(localStart), end: madridToIso(localEnd), localStart, localEnd };
}

/** Hora de pared de Madrid (YYYY-MM-DDTHH:mm) → ISO UTC (con horario de verano). */
export function madridToIso(local: string): string {
  const wall = new Date(`${local}:00Z`).getTime();
  const offset = (ms: number) => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Madrid", hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(ms));
    const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
    return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) - ms;
  };
  const first = wall - offset(wall);
  return new Date(wall - offset(first)).toISOString();
}

/** Campos de franja dentro de turno para `createOrder` cuando la orden lleva técnico. */
export function inShift(): { scheduled_start: string; scheduled_end: string } {
  const s = shiftSlot();
  return { scheduled_start: s.start, scheduled_end: s.end };
}

export async function createClientRow(admin: SupabaseClient, isActive = true): Promise<string> {
  const { data, error } = await admin
    .from("clients")
    .insert({ name: `Cliente test ${randomUUID()}`, is_active: isActive })
    .select("id")
    .single();
  if (error) throw new Error(`crear cliente: ${error.message}`);
  return data.id;
}

export async function createOrder(
  admin: SupabaseClient,
  fields: Record<string, unknown> = {},
): Promise<string> {
  const clientId = (fields.client_id as string | undefined) ?? (await createClientRow(admin));
  // RN-09 (#64): una orden con técnico necesita franja dentro de su turno; si el test no la fija,
  // se le da una hora libre del turno de mañana (técnicos 1–6 del seed).
  const slot = fields.technician_id && !("scheduled_start" in fields) ? inShift() : {};
  const { data, error } = await admin
    .from("work_orders")
    .insert({ title: "Orden test", type: "other", created_by: SEED.adminProfile, ...slot, ...fields, client_id: clientId })
    .select("id")
    .single();
  if (error) throw new Error(`crear orden: ${error.message}`);
  return data.id;
}

/** Orden in_progress del técnico 1 (admin asigna, técnico inicia). */
export async function createInProgressOrder(
  admin: SupabaseClient,
  tech1: SupabaseClient,
): Promise<string> {
  const id = await createOrder(admin, { status: "assigned", technician_id: SEED.tech1 });
  const { error } = await tech1
    .from("work_orders")
    .update({ status: "in_progress", started_at: isoAgo(60) })
    .eq("id", id);
  if (error) throw new Error(`iniciar orden: ${error.message}`);
  return id;
}

/** Técnico nuevo e inactivo (usuario de auth vía service role; perfil y ficha vía admin). */
export async function createInactiveTechnician(admin: SupabaseClient): Promise<string> {
  const { data: user, error: userError } = await serviceClient().auth.admin.createUser({
    email: `inactivo-${randomUUID()}@flow.local`,
    password: `Aa1!${randomUUID()}`,
    email_confirm: true,
  });
  if (userError || !user.user) throw new Error(`crear usuario: ${userError?.message}`);
  const { error: profileError } = await admin
    .from("profiles")
    .insert({ id: user.user.id, full_name: "Técnico inactivo", role: "technician" });
  if (profileError) throw new Error(`crear perfil: ${profileError.message}`);
  const { data, error } = await admin
    .from("technicians")
    .insert({ profile_id: user.user.id, is_active: false })
    .select("id")
    .single();
  if (error) throw new Error(`crear técnico: ${error.message}`);
  return data.id;
}
