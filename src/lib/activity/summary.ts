import { formatMoney, formatVat } from "@/lib/billing/money";
import type { ActivityAction, ActivityEntityType } from "./filters";

/*
 * Resumen legible de `activity_logs.details` (F-ACT-1). Solo se leen claves
 * conocidas (lista blanca): nunca se muestra el JSON tal cual, así que emails,
 * descripciones u otros datos que pudiera contener no llegan a la interfaz.
 * Función pura, testeable sin BD.
 */

export const ACTION_LABEL: Record<ActivityAction, string> = {
  create: "Crear",
  update: "Editar",
  deactivate: "Desactivar",
  activate: "Activar",
  assign: "Asignar",
  status_change: "Cambio de estado",
  cancel: "Cancelar",
  send: "Enviar",
  accept: "Aceptar",
  reject: "Rechazar",
};

export const ENTITY_TYPE_LABEL: Record<ActivityEntityType, string> = {
  client: "Cliente",
  technician: "Técnico",
  work_order: "Orden",
  profile: "Usuario",
  service: "Servicio",
  quote: "Presupuesto",
};

const STATUS_TEXT: Record<string, string> = {
  pending: "Pendiente",
  assigned: "Asignada",
  in_progress: "En curso",
  completed: "Completada",
  cancelled: "Cancelada",
};

const ROLE_TEXT: Record<string, string> = { admin: "Administrador", technician: "Técnico" };

/* Campos editables de una orden (update_work_order solo guarda los que cambian). */
const WORK_ORDER_FIELD_TEXT: Record<string, string> = {
  title: "título",
  description: "descripción",
  priority: "prioridad",
  type: "tipo",
  scheduled_start: "inicio",
  scheduled_end: "fin",
};

/* Campos de un servicio que update_service guarda solo si cambian (`name` va siempre: no se lista). */
const SERVICE_FIELD_TEXT: Record<string, string> = {
  description: "descripción",
  unit_price_cents: "precio",
  vat_rate: "IVA",
};

const QUOTE_STATUS_TEXT: Record<string, string> = {
  draft: "Borrador",
  sent: "Enviado",
  accepted: "Aceptado",
  rejected: "Rechazado",
};

type Details = Record<string, unknown>;

export function asDetails(value: unknown): Details {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Details) : {};
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;

/* Ids de técnico citados en `details` (asignaciones), para resolver sus nombres. */
export function technicianIdsIn(details: unknown): string[] {
  const d = asDetails(details);
  return ["technician_id", "from_technician_id", "to_technician_id"]
    .map((key) => text(d[key]))
    .filter((id): id is string => id !== null);
}

/* Nombre o código guardado en `details` (respaldo si el elemento ya no se puede leer). */
export function labelFromDetails(details: unknown): string | null {
  const d = asDetails(details);
  return text(d.code) ?? text(d.name) ?? text(d.full_name);
}

export function summarizeActivity(
  action: string,
  entityType: string,
  details: unknown,
  technicianName: (id: string) => string | null,
): string | null {
  const d = asDetails(details);
  const status = (value: unknown) => STATUS_TEXT[text(value) ?? ""] ?? null;
  const tech = (value: unknown) => {
    const id = text(value);
    return id ? (technicianName(id) ?? "técnico sin nombre") : null;
  };

  if (entityType === "work_order") {
    switch (action) {
      case "create": {
        const who = tech(d.technician_id);
        return who ? `Asignada a ${who}` : "Sin asignar";
      }
      case "update": {
        const fields = Object.keys(WORK_ORDER_FIELD_TEXT)
          .filter((key) => key in d)
          .map((key) => WORK_ORDER_FIELD_TEXT[key]);
        if (fields.length) return `Cambios: ${fields.join(", ")}`;
        /* set_work_order_lines (#49): details.lines = [{service_id, description, quantity}]. */
        if (Array.isArray(d.lines)) return `Líneas de servicio: ${linesText(d.lines.length)}`;
        return null;
      }
      case "assign": {
        const from = tech(d.from_technician_id);
        const to = tech(d.to_technician_id);
        if (!to) return from ? `Desasignada (antes: ${from})` : "Desasignada";
        return from ? `Reasignada de ${from} a ${to}` : `Asignada a ${to}`;
      }
      case "status_change": {
        const from = status(d.from);
        const to = status(d.to);
        return from && to ? `${from} → ${to}` : to;
      }
      case "cancel": {
        const from = status(d.from_status);
        return from ? `Estado anterior: ${from}` : null;
      }
    }
    return null;
  }

  if (entityType === "service") return summarizeService(action, d);
  if (entityType === "quote") return summarizeQuote(action, d);

  if (entityType === "profile" && action === "create") {
    const role = ROLE_TEXT[text(d.role) ?? ""];
    return role ? `Rol: ${role}` : null;
  }

  if (entityType === "technician" && action === "update") {
    const shifts = summarizeShifts(d);
    if (shifts) return shifts;
  }

  /* Registros antiguos (antes de `activate`): reactivación guardada como update + is_active. */
  if (action === "update" && d.is_active === true) return "Reactivación";

  return null;
}

const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const linesText = (n: number) => (n === 1 ? "1 línea" : `${n} líneas`);

/* Servicios (#49): details de create_service y update_service (DATABASE §4). */
function summarizeService(action: string, d: Details): string | null {
  if (action === "create") {
    const price = num(d.unit_price_cents);
    const vat = num(d.vat_rate);
    if (price === null) return null;
    return vat === null ? formatMoney(price) : `${formatMoney(price)} · IVA ${formatVat(vat)}`;
  }
  if (action === "update") {
    const fields = Object.keys(SERVICE_FIELD_TEXT)
      .filter((key) => key in d)
      .map((key) => SERVICE_FIELD_TEXT[key]);
    return fields.length ? `Cambios: ${fields.join(", ")}` : null;
  }
  return null;
}

/* Presupuestos (#49): save_quote {code, client_id, lines}, reject_quote {code, from_status}, accept_quote {code, work_order_id, work_order_code}. */
function summarizeQuote(action: string, d: Details): string | null {
  switch (action) {
    case "create":
    case "update": {
      const lines = num(d.lines);
      return lines === null ? null : linesText(lines);
    }
    case "reject": {
      const from = QUOTE_STATUS_TEXT[text(d.from_status) ?? ""];
      return from ? `Estado anterior: ${from}` : null;
    }
    case "accept": {
      const order = text(d.work_order_code);
      return order ? `Orden ${order} creada` : null;
    }
  }
  return null;
}

/* Turnos (#63): set_technician_week {shifts: [{weekday, shift}]} y add/remove_shift_exception
   {shift_exception: {op, date, kind, shift}}. El motivo nunca se guarda ni se muestra. */
const WEEKDAY_LETTER = ["L", "M", "X", "J", "V", "S", "D"];
const SHIFT_TEXT: Record<string, string> = { morning: "mañana", afternoon: "tarde" };

/* [1,2,3,5] → "L–X, V". */
function weekdayRuns(days: number[]): string {
  const runs: string[] = [];
  let start = days[0];
  for (let i = 1; i <= days.length; i++) {
    if (i < days.length && days[i] === days[i - 1] + 1) continue;
    const end = days[i - 1];
    const letter = (n: number) => WEEKDAY_LETTER[n - 1];
    runs.push(start === end ? letter(start) : `${letter(start)}–${letter(end)}`);
    start = days[i];
  }
  return runs.join(", ");
}

/* "YYYY-MM-DD" → "dd/mm". */
const dayMonth = (value: unknown): string | null => {
  const match = typeof value === "string" ? /^\d{4}-(\d{2})-(\d{2})$/.exec(value) : null;
  return match ? `${match[2]}/${match[1]}` : null;
};

function summarizeShifts(d: Details): string | null {
  if (Array.isArray(d.shifts)) {
    const byShift = new Map<string, number[]>();
    for (const item of d.shifts.map(asDetails)) {
      const weekday = num(item.weekday);
      const shift = text(item.shift);
      if (weekday === null || weekday < 1 || weekday > 7 || !shift || !(shift in SHIFT_TEXT)) continue;
      byShift.set(shift, [...(byShift.get(shift) ?? []), weekday]);
    }
    if (byShift.size === 0) return "Semana: todos los días libres";
    const parts = ["morning", "afternoon"]
      .filter((shift) => byShift.has(shift))
      .map((shift) => `${weekdayRuns((byShift.get(shift) ?? []).sort((a, b) => a - b))} ${SHIFT_TEXT[shift]}`);
    return `Semana: ${parts.join(" · ")}`;
  }

  const exception = asDetails(d.shift_exception);
  const op = text(exception.op);
  const date = dayMonth(exception.date);
  const kind = text(exception.kind);
  if ((op !== "add" && op !== "remove") || !date || (kind !== "off" && kind !== "extra")) return null;
  const verb = op === "add" ? "Añade" : "Quita";
  const shift = SHIFT_TEXT[text(exception.shift) ?? ""];
  const what = kind === "off" ? "libre" : shift ? `turno extra (${shift})` : "turno extra";
  return `${verb} ${what} el ${date}`;
}
