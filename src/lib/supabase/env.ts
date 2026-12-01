/*
 * Variables públicas de Supabase. Se leen con acceso estático
 * (process.env.NEXT_PUBLIC_…) para que Next pueda incrustarlas en el bundle
 * del navegador. Si faltan, se lanza un error claro en tiempo de ejecución.
 */
export function supabaseEnv(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY (ver scripts/setup-local-env.mjs).",
    );
  }
  return { url, anonKey };
}
