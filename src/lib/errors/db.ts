import "server-only";

/*
 * Única traducción de errores de base de datos (ARCHITECTURE §8).
 * Cada módulo mapea la categoría a su mensaje en español; los matices de
 * regla (RN-01, transiciones…) siguen en su módulo. Nunca se muestra el
 * texto de la BD al usuario.
 */
export type DbErrorCategory = "forbidden" | "not_found" | "conflict" | "rule" | "network" | "unknown";

/* Forma común de PostgrestError, AuthError y Error. */
export type DbErrorLike = {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
  name?: string;
};

const CATEGORY_BY_CODE: Record<string, DbErrorCategory> = {
  "42501": "forbidden",
  P0002: "not_found",
  PGRST116: "not_found",
  "23505": "conflict",
  "23514": "rule",
  P0001: "rule",
};

function asErrorLike(error: unknown): DbErrorLike | null {
  return typeof error === "object" && error !== null ? (error as DbErrorLike) : null;
}

/* Fallo de red hacia Supabase: fetch rechazado (supabase-js lo envuelve con código vacío). */
function isNetworkError(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  const e = asErrorLike(error);
  if (!e) return false;
  if (e.name === "AuthRetryableFetchError" || e.name === "FetchError") return true;
  return !e.code && /fetch failed|TypeError: fetch|ECONNREFUSED|ENOTFOUND|ETIMEDOUT/.test(e.message ?? "");
}

export function classifyDbError(error: unknown): DbErrorCategory {
  const code = asErrorLike(error)?.code;
  if (code && code in CATEGORY_BY_CODE) return CATEGORY_BY_CODE[code];
  if (isNetworkError(error)) return "network";
  return "unknown";
}
