import { classifyDbError } from "@/lib/errors/db";

/*
 * Traduce los errores de las RPC de órdenes a mensajes legibles. La categoría
 * viene de `classifyDbError` (ARCHITECTURE §8); aquí solo se afinan, por el
 * texto del trigger o CHECK, las de permiso (RN-05) y regla (RN-01, RN-03,
 * transiciones de SPEC §4). Nunca se muestra el mensaje técnico de la BD.
 */
export const WORK_ORDER_ERRORS = {
  forbidden: "No tienes permiso para gestionar órdenes.",
  notFound: "La orden ya no existe.",
  inactiveClient: "El cliente no existe o está desactivado. Elige un cliente activo.",
  inactiveTechnician: "El técnico no existe o está desactivado. Elige un técnico activo.",
  schedule: "La fecha de fin debe ser posterior a la de inicio.",
  final: "La orden está completada o cancelada y ya no se puede modificar.",
  transition: "Esa acción no está permitida en el estado actual de la orden.",
  noop: "La orden ya tiene esa asignación.",
  title: "Escribe el título de la orden.",
  notAssigned: "Esta orden no está asignada a ti.",
  resolution: "Escribe las notas de resolución para completar la orden.",
  futureDate: "Las horas de inicio y fin de la orden no pueden ser futuras.",
  completedBeforeStart: "La orden no puede completarse antes de haberse iniciado.",
} as const;

export function workOrderErrorMessage(
  error: { code?: string; message?: string } | null | undefined,
  fallback: string,
): string {
  if (!error) return fallback;
  const message = error.message ?? "";

  switch (classifyDbError(error)) {
    case "forbidden":
      /* Técnico (RN-05): orden ajena o transición que no le corresponde. */
      if (message.includes("no está asignada a este técnico")) return WORK_ORDER_ERRORS.notAssigned;
      if (message.includes("no permitida al técnico") || message.includes("solo edita órdenes en curso")) {
        return WORK_ORDER_ERRORS.transition;
      }
      return WORK_ORDER_ERRORS.forbidden;
    case "not_found":
      return WORK_ORDER_ERRORS.notFound;
    case "rule":
      return ruleMessage(message) ?? fallback;
    default:
      return fallback;
  }
}

/* Detalle de la regla incumplida, según el texto del trigger o del CHECK. */
function ruleMessage(message: string): string | null {
  if (message.includes("RN-01: el cliente")) return WORK_ORDER_ERRORS.inactiveClient;
  if (message.includes("RN-01: el técnico")) return WORK_ORDER_ERRORS.inactiveTechnician;
  if (message.includes("work_orders_schedule_order_chk")) return WORK_ORDER_ERRORS.schedule;
  /* RN-03 de ejecución: started_at/completed_at futuras o completed_at < started_at. */
  if (message.includes("no puede ser futura")) return WORK_ORDER_ERRORS.futureDate;
  if (message.includes("work_orders_completed_after_started_chk")) return WORK_ORDER_ERRORS.completedBeforeStart;
  if (message.includes("no se puede modificar")) return WORK_ORDER_ERRORS.final;
  if (message.includes("ASSIGN_NOOP")) return WORK_ORDER_ERRORS.noop;
  if (message.includes("work_orders_completed_fields_chk")) return WORK_ORDER_ERRORS.resolution;
  if (message.includes("SPEC §4")) return WORK_ORDER_ERRORS.transition;
  if (message.includes("title")) return WORK_ORDER_ERRORS.title;
  return null;
}
