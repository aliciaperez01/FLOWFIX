import { classifyDbError } from "@/lib/errors/db";

/*
 * Traduce los errores de las RPC de órdenes a mensajes legibles. La categoría
 * viene de `classifyDbError` (ARCHITECTURE §8); aquí solo se afinan, por el
 * texto del trigger o CHECK, las de permiso (RN-05) y regla (RN-01, RN-03,
 * transiciones de SPEC §4) y turnos (RN-09, #64: SHIFT_OUTSIDE,
 * SHIFT_WEEK_HOURS, SHIFT_REST_DAYS; de su texto solo se toman la fecha y las
 * horas). Nunca se muestra el mensaje técnico de la BD.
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
  shiftNoDate: "La orden no tiene fecha planificada: indica el inicio antes de asignar un técnico.",
  shiftOutside: "El técnico no tiene turno que cubra la franja de la orden. Elige otro técnico o cambia la fecha.",
  shiftWeekHours: "Con esta orden el técnico superaría las 40 h semanales. Elige otro técnico o cambia la fecha.",
  shiftRestDays: "Con esta orden el técnico se quedaría con menos de 2 días libres esa semana.",
} as const;

/* dd/mm/aaaa y horas (n o n.n) del texto de la BD, para concretar el aviso. */
const DATE_RE = /\d{2}\/\d{2}\/\d{4}/;
const HOURS_RE = /sumaría (\d+(?:\.\d)?) h/;

/* Avisos de RN-09 (#64), con el día o las horas si la BD los da. */
function shiftMessage(message: string): string | null {
  const date = message.match(DATE_RE)?.[0];
  if (message.includes("SHIFT_OUTSIDE")) {
    if (message.includes("no tiene fecha programada")) return WORK_ORDER_ERRORS.shiftNoDate;
    if (!date) return WORK_ORDER_ERRORS.shiftOutside;
    if (message.includes("no tiene turno el")) {
      return `El técnico no tiene turno el ${date}. Elige otro técnico o cambia la fecha.`;
    }
    const edge = message.includes("el inicio") ? "inicio" : "fin";
    const range = message.match(/\((\d{2}:\d{2}–\d{2}:\d{2})\)/)?.[1];
    return `El ${edge} de la orden queda fuera del turno del técnico${range ? ` (${range})` : ""} el ${date}. Elige otro técnico o cambia la hora.`;
  }
  if (message.includes("SHIFT_WEEK_HOURS")) {
    const hours = message.match(HOURS_RE)?.[1];
    if (!hours || !date) return WORK_ORDER_ERRORS.shiftWeekHours;
    return `Con esta orden el técnico sumaría ${hours.replace(".", ",")} h la semana del ${date} (máximo 40 h). Elige otro técnico o cambia la fecha.`;
  }
  if (message.includes("SHIFT_REST_DAYS")) {
    return date ? `Con esta orden el técnico se quedaría con menos de 2 días libres la semana del ${date}.` : WORK_ORDER_ERRORS.shiftRestDays;
  }
  return null;
}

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
  const shift = shiftMessage(message);
  if (shift) return shift;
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
