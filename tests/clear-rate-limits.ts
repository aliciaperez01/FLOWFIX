// Issue #99 · RN-13: en local y en CI todo llega desde 127.0.0.1, así que los tests vacían
// `rate_limits` (con service_role) antes de cada fichero o spec para no acumular contadores
// (ARCHITECTURE §5.2). Solo contra Supabase local.
import { createClient } from "@supabase/supabase-js";

export async function clearRateLimits(url: string, serviceKey: string): Promise<void> {
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await admin.from("rate_limits").delete().neq("key", "");
  if (error) throw new Error(`No se pudo vaciar rate_limits: ${error.message}`);
}
