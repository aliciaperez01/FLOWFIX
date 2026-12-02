/*
 * Traduce los errores de las RPC de órdenes a mensajes legibles.
 * Códigos: 42501 (sin permiso, RN-05), P0002 (no existe) y 23514 (reglas de
 * negocio de los triggers y CHECK: RN-01, RN-03, transiciones de SPEC §4).
 * Nunca se muestra el mensaje técnico de la BD.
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
} as const;

export function workOrderErrorMessage(
  error: { code?: string; message?: string } | null | undefined,
  fallback: string,
): string {
  if (!error) return fallback;
  const message = error.message ?? "";

  if (error.code === "42501") return WORK_ORDER_ERRORS.forbidden;
  if (error.code === "P0002") return WORK_ORDER_ERRORS.notFound;
  if (error.code !== "23514") return fallback;

  if (message.includes("RN-01: el cliente")) return WORK_ORDER_ERRORS.inactiveClient;
  if (message.includes("RN-01: el técnico")) return WORK_ORDER_ERRORS.inactiveTechnician;
  if (message.includes("work_orders_schedule_order_chk") || message.includes("RN-03")) {
    return WORK_ORDER_ERRORS.schedule;
  }
  if (message.includes("no se puede modificar")) return WORK_ORDER_ERRORS.final;
  if (message.includes("ASSIGN_NOOP")) return WORK_ORDER_ERRORS.noop;
  if (message.includes("SPEC §4")) return WORK_ORDER_ERRORS.transition;
  if (message.includes("title")) return WORK_ORDER_ERRORS.title;
  return fallback;
}
