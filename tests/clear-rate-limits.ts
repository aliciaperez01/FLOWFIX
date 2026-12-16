// Issue #99 · RN-13: en local y en CI todo llega desde 127.0.0.1, así que los tests vacían
// `rate_limits` (con service_role) antes de cada fichero o spec para no acumular contadores
// (ARCHITECTURE §5.2). Solo contra Supabase local. Las claves `test:…` (rate-limits.test.ts, únicas
// por UUID) no se tocan: otro fichero que arranca en paralelo no debe vaciarlas a mitad de un test.
import { createClient } from "@supabase/supabase-js";

export async function clearRateLimits(url: string, serviceKey: string): Promise<void> {
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await admin.from("rate_limits").delete().neq("key", "").not("key", "like", "test:%");
  if (error) throw new Error(`No se pudo vaciar rate_limits: ${error.message}`);
}
