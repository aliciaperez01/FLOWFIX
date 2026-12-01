import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import type { Database } from "@/types/supabase";
import { supabaseEnv } from "./env";

/*
 * Cliente de Supabase para Server Components, Server Actions y Route Handlers.
 * Usa la sesión de las cookies de la petición (siempre en tiempo de petición).
 * En Server Components no se pueden escribir cookies: el refresco lo hace el proxy.
 */
export async function createClient() {
  const cookieStore = await cookies();
  const { url, anonKey } = supabaseEnv();

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Llamado desde un Server Component: lo ignora; el proxy refresca la sesión.
        }
      },
    },
  });
}
