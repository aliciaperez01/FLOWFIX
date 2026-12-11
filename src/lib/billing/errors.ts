import "server-only";

import { classifyDbError } from "@/lib/errors/db";
import { workOrderErrorMessage } from "@/lib/work-orders/errors";

/*
 * Traduce los errores de las RPC de servicios y presupuestos (#49) y de los
 * triggers de integridad (#56). La categoría viene de `classifyDbError`
 * (ARCHITECTURE §8); la regla concreta, del prefijo del mensaje de la BD
 * (DATABASE §4). Nunca se muestra el texto técnico.
 */
export const BILLING_ERRORS = {
  forbidden: "No tienes permiso para gestionar servicios y presupuestos.",
  serviceNotFound: "El servicio ya no existe.",
  quoteNotFound: "El presupuesto ya no existe.",
  notDraft: "El presupuesto ya no está en borrador y no se puede editar.",
  transition: "Esa acción no está permitida en el estado actual del presupuesto.",
  noLines: "Añade al menos una línea antes de enviar el presupuesto.",
  locked: "El presupuesto está cerrado (enviado, aceptado o rechazado) y no se puede modificar.",
  clientMismatch: "La orden debe ser del mismo cliente que el presupuesto.",
  serviceInactive: "Una de las líneas usa un servicio desactivado. Cámbialo por uno activo o quita la línea.",
  inactiveClient: "El cliente no existe o está desactivado. Elige un cliente activo.",
  quantity: "La cantidad de cada línea debe ser mayor que 0.",
  orderLinesLocked: "La orden está completada o cancelada: sus servicios ya no se pueden cambiar.",
  noDelete: "No se permite borrar presupuestos ni órdenes; usa el rechazo o la cancelación.",
} as const;

const RULES: readonly [prefix: string, message: string][] = [
  ["QUOTE_NOT_DRAFT", BILLING_ERRORS.notDraft],
  ["QUOTE_NO_LINES", BILLING_ERRORS.noLines],
  ["QUOTE_TRANSITION", BILLING_ERRORS.transition],
  ["QUOTE_LOCKED", BILLING_ERRORS.locked],
  ["QUOTE_CLIENT_MISMATCH", BILLING_ERRORS.clientMismatch],
  ["SERVICE_INACTIVE", BILLING_ERRORS.serviceInactive],
  ["ORDER_LINES_LOCKED", BILLING_ERRORS.orderLinesLocked],
  ["RN-01: el cliente", BILLING_ERRORS.inactiveClient],
  ["La cantidad", BILLING_ERRORS.quantity],
];

export function billingErrorMessage(
  error: { code?: string; message?: string } | null | undefined,
  fallback: string,
): string {
  if (!error) return fallback;
  const message = error.message ?? "";

  switch (classifyDbError(error)) {
    case "forbidden":
      return message.startsWith("RN-06") ? BILLING_ERRORS.noDelete : BILLING_ERRORS.forbidden;
    case "not_found":
      if (message.startsWith("El servicio")) return BILLING_ERRORS.serviceNotFound;
      if (message.startsWith("El presupuesto")) return BILLING_ERRORS.quoteNotFound;
      return workOrderErrorMessage(error, fallback);
    case "rule": {
      const rule = RULES.find(([prefix]) => message.startsWith(prefix));
      /* Al aceptar, la orden la crea create_work_order: sus reglas (RN-03…) se traducen como en Órdenes. */
      return rule ? rule[1] : workOrderErrorMessage(error, fallback);
    }
    default:
      return fallback;
  }
}
