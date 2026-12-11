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
};

export const ENTITY_TYPE_LABEL: Record<ActivityEntityType, string> = {
  client: "Cliente",
  technician: "Técnico",
  work_order: "Orden",
  profile: "Usuario",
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
        return fields.length ? `Cambios: ${fields.join(", ")}` : null;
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

  if (entityType === "profile" && action === "create") {
    const role = ROLE_TEXT[text(d.role) ?? ""];
    return role ? `Rol: ${role}` : null;
  }

  /* Registros antiguos (antes de `activate`): reactivación guardada como update + is_active. */
  if (action === "update" && d.is_active === true) return "Reactivación";

  return null;
}
