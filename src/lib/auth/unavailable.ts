/*
 * Supabase Auth no responde (red o 5xx): no dice nada sobre la sesión, así que
 * no equivale a «sin sesión» (ARCHITECTURE §8). Los 4xx sí son sesión no válida.
 * Sin `server-only`: también lo usa el proxy.
 */
export function isAuthUnavailable(error: { name?: string; status?: number } | null | undefined): boolean {
  if (!error) return false;
  if (error.name === "AuthRetryableFetchError") return true;
  return error.status !== undefined && (error.status === 0 || error.status >= 500);
}
