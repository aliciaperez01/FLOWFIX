import "server-only";

import { createClient } from "@supabase/supabase-js";

import { supabaseEnv } from "./env";

/*
 * Cliente de Supabase con la clave de administrador (ARCHITECTURE §5).
 * `server-only` hace fallar el build si algún módulo cliente lo importa.
 * Solo para Supabase Auth desde Server Actions protegidas con requireRole("admin"):
 * createUser, updateUserById (ban_duration) y deleteUser (deshacer un alta fallida).
 * También Storage del bucket privado de fotos (RN-11, src/lib/photos): subir, borrar
 * y firmar URL tras requireRole y comprobar la orden con la sesión.
 * Los datos de negocio van siempre con el cliente de sesión y RLS.
 * Sin sesión persistente: cada llamada es independiente y nada se guarda en cookies.
 */
export function createAdminClient() {
  const { url } = supabaseEnv();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) {
    // El mensaje no incluye valores; solo indica cómo generar el entorno.
    throw new Error("Falta la clave de administrador de Supabase (ver scripts/setup-local-env.mjs).");
  }

  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
