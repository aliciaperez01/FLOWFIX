/*
 * Turnos de técnicos (SPEC F-TEC-3/4, RN-09; DATABASE `shift_kind`, `shift_window`).
 * Constantes y funciones puras, sin BD: las mismas reglas que imponen los
 * triggers, para avisar en la interfaz antes de guardar. Horas en Europe/Madrid.
 * Los días son `YYYY-MM-DD`; el día de la semana es ISO (1 = lunes … 7 = domingo).
 */

export const SHIFT_KINDS = ["morning", "afternoon"] as const;
export type ShiftKind = (typeof SHIFT_KINDS)[number];

export const SHIFT_EXCEPTION_KINDS = ["off", "extra"] as const;
export type ShiftExceptionKind = (typeof SHIFT_EXCEPTION_KINDS)[number];

/* Misma constante que `shift_window` en la BD. */
export const SHIFT_WINDOWS: Record<ShiftKind, { start: string; end: string }> = {
  morning: { start: "07:00", end: "15:00" },
  afternoon: { start: "14:00", end: "22:00" },
};

export const SHIFT_LABEL: Record<ShiftKind, string> = { morning: "Mañana", afternoon: "Tarde" };

export const SHIFT_EXCEPTION_LABEL: Record<ShiftExceptionKind, string> = {
  off: "Libre",
  extra: "Turno extra",
};

/* RN-09: al menos 2 días libres por semana → como máximo 5 con turno. */
export const MIN_REST_DAYS = 2;
export const MAX_SHIFT_DAYS = 7 - MIN_REST_DAYS;

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const WEEKDAY_LABEL: Record<Weekday, string> = {
  1: "Lunes",
  2: "Martes",
  3: "Miércoles",
  4: "Jueves",
  5: "Viernes",
  6: "Sábado",
  7: "Domingo",
};

export type WeekShift = { weekday: Weekday; shift: ShiftKind };
export type ShiftException = { date: string; kind: ShiftExceptionKind; shift: ShiftKind | null };

export function isShiftKind(value: unknown): value is ShiftKind {
  return typeof value === "string" && (SHIFT_KINDS as readonly string[]).includes(value);
}

/* «Mañana · 07:00–15:00». */
export function shiftText(shift: ShiftKind): string {
  const { start, end } = SHIFT_WINDOWS[shift];
  return `${SHIFT_LABEL[shift]} · ${start}–${end}`;
}

/* Día ISO de `YYYY-MM-DD` (1 = lunes … 7 = domingo), sin zona: aritmética de calendario. */
export function isoWeekday(date: string): Weekday {
  const [year, month, day] = date.split("-").map(Number);
  const js = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (js === 0 ? 7 : js) as Weekday;
}

/* Los 7 días (lunes → domingo) de la semana ISO que contiene `date`. */
export function isoWeekDates(date: string): string[] {
  const [year, month, day] = date.split("-").map(Number);
  const monday = day - (isoWeekday(date) - 1);
  return Array.from({ length: 7 }, (_, index) =>
    new Date(Date.UTC(year, month - 1, monday + index)).toISOString().slice(0, 10),
  );
}

/*
 * Turno de un día (como `technician_shift_on`): la excepción manda (libre → null,
 * extra → su turno); si no hay, el de la semana tipo. null = libre.
 */
export function shiftOn(
  date: string,
  week: readonly WeekShift[],
  exceptions: readonly ShiftException[],
): ShiftKind | null {
  const exception = exceptions.find((item) => item.date === date);
  if (exception) return exception.kind === "extra" ? exception.shift : null;
  const weekday = isoWeekday(date);
  return week.find((item) => item.weekday === weekday)?.shift ?? null;
}

/* Días libres en la semana ISO que contiene `date` (como `shift_rest_days`). */
export function restDaysInWeek(
  date: string,
  week: readonly WeekShift[],
  exceptions: readonly ShiftException[],
): number {
  return isoWeekDates(date).filter((day) => shiftOn(day, week, exceptions) === null).length;
}

/* Comprobación previa de la semana tipo (UX; la BD lo vuelve a comprobar). */
export function weekError(week: readonly WeekShift[]): string | null {
  const weekdays = new Set(week.map((item) => item.weekday));
  if (weekdays.size !== week.length) return "Cada día solo puede tener un turno.";
  if (week.length > MAX_SHIFT_DAYS) {
    return `Un técnico trabaja como máximo ${MAX_SHIFT_DAYS} días a la semana: deja al menos ${MIN_REST_DAYS} libres.`;
  }
  return null;
}

/*
 * Comprobación previa de un turno extra (UX): solo en un día sin turno en la
 * semana tipo y sin dejar menos de 2 días libres en esa semana.
 */
export function extraError(
  date: string,
  week: readonly WeekShift[],
  exceptions: readonly ShiftException[],
): string | null {
  if (week.some((item) => item.weekday === isoWeekday(date))) {
    return "Ese día ya tiene turno en la semana tipo: un turno extra solo va en un día libre.";
  }
  if (restDaysInWeek(date, week, exceptions) - 1 < MIN_REST_DAYS) {
    return `Con ese turno extra la semana quedaría con menos de ${MIN_REST_DAYS} días libres.`;
  }
  return null;
}
