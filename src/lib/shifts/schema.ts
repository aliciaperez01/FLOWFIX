import { z } from "@/lib/validation/zod";

import { SHIFT_EXCEPTION_KINDS, SHIFT_KINDS, WEEKDAYS, type Weekday, type WeekShift } from "./shifts";

/* Entradas de los formularios de turnos (F-TEC-3/4). Validación de servidor; la BD es la última barrera. */

/* z.guid y no z.uuid: los ids del seed no siguen la variante RFC 4122. */
export const shiftIdSchema = z.guid();

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/* Día `YYYY-MM-DD` real entre 2000 y 2100. */
const dateKey = z
  .string()
  .trim()
  .regex(DATE_KEY, "Elige una fecha.")
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const check = new Date(Date.UTC(year, month - 1, day));
    return year >= 2000 && year <= 2100 && check.getUTCMonth() === month - 1 && check.getUTCDate() === day;
  }, "La fecha no es válida.");

/*
 * Semana tipo desde el formulario: un campo `day-<1..7>` por día con
 * `morning`, `afternoon` o `` (libre).
 */
export function readWeek(formData: FormData): WeekShift[] | null {
  const week: WeekShift[] = [];
  for (const weekday of WEEKDAYS) {
    const raw = formData.get(`day-${weekday}`);
    if (raw === null || raw === "") continue;
    const parsed = z.enum(SHIFT_KINDS).safeParse(raw);
    if (!parsed.success) return null;
    week.push({ weekday: weekday as Weekday, shift: parsed.data });
  }
  return week;
}

/* Alta de excepción: el libre lleva motivo (vacaciones, baja, permiso); el extra, turno. */
export const shiftExceptionSchema = z
  .object({
    date: dateKey,
    kind: z.enum(SHIFT_EXCEPTION_KINDS, "Elige el tipo de excepción."),
    shift: z.string().trim(),
    reason: z.string().trim().max(500, "El motivo no puede superar los 500 caracteres."),
  })
  .superRefine((value, ctx) => {
    if (value.kind === "extra" && !(SHIFT_KINDS as readonly string[]).includes(value.shift)) {
      ctx.addIssue({ code: "custom", path: ["shift"], message: "Elige el turno del día extra." });
    }
    if (value.kind === "off" && value.reason === "") {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "Escribe el motivo (vacaciones, baja, permiso…)." });
    }
  })
  .transform((value) => ({
    date: value.date,
    kind: value.kind,
    shift: value.kind === "extra" ? (value.shift as (typeof SHIFT_KINDS)[number]) : null,
    reason: value.reason === "" ? null : value.reason,
  }));

export type ShiftExceptionInput = z.infer<typeof shiftExceptionSchema>;
export type ShiftExceptionField = "date" | "kind" | "shift" | "reason";
