import "server-only";

import { classifyDbError, type DbErrorLike } from "./db";

/*
 * Registro de errores del servidor (ARCHITECTURE §8): una línea JSON por error.
 * Nivel `warn` para lo esperado (FLOW_VAL: conflict y rule); el resto, `error`.
 * En producción no se incluyen `message`/`details`/`hint` (pueden llevar datos
 * de la fila o del formulario); en desarrollo, sí. El contexto admite solo
 * valores simples y descarta claves sensibles: nunca contraseñas, tokens,
 * cookies, emails ni contenido de formularios.
 */
type LogCategory = "FLOW_AUTH" | "FLOW_VAL" | "FLOW_RES" | "FLOW_DB" | "FLOW_NET" | "FLOW_SYS";

export type LogContext = Record<string, string | number | boolean | null | undefined>;

const SENSITIVE_KEY = /pass|token|cookie|secret|email|authorization|session|key/i;

function categoryOf(error: unknown): LogCategory {
  const e = typeof error === "object" && error !== null ? (error as DbErrorLike) : null;
  switch (classifyDbError(error)) {
    case "forbidden":
      return "FLOW_AUTH";
    case "not_found":
      return "FLOW_RES";
    case "conflict":
    case "rule":
      return "FLOW_VAL";
    case "network":
      return "FLOW_NET";
    default:
      /* Errores de Supabase Auth (AuthApiError…) y resto con código de PostgreSQL. */
      if (e?.name?.startsWith("Auth")) return "FLOW_AUTH";
      return e?.code ? "FLOW_DB" : "FLOW_SYS";
  }
}

/* Nombre de constraint (no son datos): `constraint "x"` o sufijos habituales. */
function constraintOf(text: string): string | undefined {
  return (
    /constraint "([^"]+)"/.exec(text)?.[1] ??
    /\b([a-z0-9_]+_(?:chk|check|key|pkey|fkey))\b/.exec(text)?.[1]
  );
}

function safeContext(context: LogContext | undefined): LogContext | undefined {
  if (!context) return undefined;
  const entries = Object.entries(context).filter(([key]) => !SENSITIVE_KEY.test(key));
  return entries.length ? Object.fromEntries(entries) : undefined;
}

export function logServerError(operation: string, error: unknown, context?: LogContext): void {
  const e = typeof error === "object" && error !== null ? (error as DbErrorLike & { digest?: unknown }) : null;
  const text = [e?.message, e?.details, e?.hint].filter(Boolean).join(" ");
  const isProduction = process.env.NODE_ENV === "production";

  const category = categoryOf(error);
  const level = category === "FLOW_VAL" ? "warn" : "error";

  const entry = {
    level,
    category,
    operation,
    code: e?.code || undefined,
    constraint: constraintOf(text),
    digest: typeof e?.digest === "string" ? e.digest : undefined,
    context: safeContext(context),
    at: new Date().toISOString(),
    ...(isProduction
      ? {}
      : {
          message: e?.message ?? (e ? undefined : String(error)),
          details: e?.details || undefined,
          hint: e?.hint || undefined,
        }),
  };

  console[level](JSON.stringify(entry));
}
