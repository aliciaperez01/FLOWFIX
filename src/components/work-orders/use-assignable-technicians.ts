"use client";

import { useEffect, useState } from "react";

import { listAssignableTechnicians, type AssignableResult } from "@/lib/work-orders/assignable";
import type { AssignableQuery } from "@/lib/validation/work-orders";

const LOAD_ERROR = "No se pudieron cargar los técnicos disponibles. Inténtalo de nuevo.";
/* Espera tras teclear en las fechas antes de consultar. */
const DEBOUNCE_MS = 250;

/*
 * Técnicos asignables para la franja de una orden (F-OT-2, RN-09, #64).
 * Consulta la Server Action cada vez que cambia `query` (con una pequeña
 * espera); `null` = no consultar. Solo devuelve el resultado de la consulta
 * actual (`loading` mientras llega), así una respuesta vieja nunca se muestra.
 */
export function useAssignableTechnicians(query: AssignableQuery | null) {
  const key = query ? JSON.stringify(query) : null;
  const [result, setResult] = useState<{ key: string; data: AssignableResult } | null>(null);

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      listAssignableTechnicians(JSON.parse(key) as AssignableQuery).then(
        (data) => {
          if (!cancelled) setResult({ key, data });
        },
        () => {
          if (!cancelled) setResult({ key, data: { status: "error", message: LOAD_ERROR } });
        },
      );
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key]);

  const data = result !== null && result.key === key ? result.data : null;
  return { loading: key !== null && data === null, data };
}
