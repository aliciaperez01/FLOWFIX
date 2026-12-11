// Helpers de integración contra Supabase local (no usar contra producción).
// Las URL y claves se leen en tiempo de ejecución de `npx supabase status -o env`;
// no se escriben en ningún archivo.
import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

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

export async function signIn(email: string, password = SEED_PASSWORD): Promise<SupabaseClient> {
  const client = anonClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return client;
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
  const { data, error } = await admin
    .from("work_orders")
    .insert({ title: "Orden test", type: "other", created_by: SEED.adminProfile, ...fields, client_id: clientId })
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
    password: randomUUID(),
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
