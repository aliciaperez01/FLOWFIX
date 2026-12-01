import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "@/types/supabase";
import { supabaseEnv } from "./env";

/* Cliente de Supabase para Client Components (solo clave anónima; RLS manda). */
export function createClient() {
  const { url, anonKey } = supabaseEnv();
  return createBrowserClient<Database>(url, anonKey);
}
