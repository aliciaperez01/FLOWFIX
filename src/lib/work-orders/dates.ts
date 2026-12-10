/*
 * Fechas de órdenes (timestamptz en UTC en la BD). Todo se interpreta y se
 * muestra en la zona de la aplicación (ARCHITECTURE §4), esté donde esté el
 * navegador o el servidor: tabla, filtros y `datetime-local` de los formularios
 * (el servidor convierte la hora de pared a UTC, con horario de verano).
 */
export const APP_TIME_ZONE = "Europe/Madrid";

/* Hora de pared de `timeZone` en ese instante, en sus partes. */
function zonedParts(utcMs: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

/* Diferencia (ms) entre la hora de pared de `timeZone` y UTC en ese instante. */
function zoneOffsetMs(utcMs: number, timeZone: string): number {
  const p = zonedParts(utcMs, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - utcMs;
}

/*
 * Hora de pared (como si fuera UTC, en ms) → instante UTC real en `timeZone`.
 * Dos pasadas para acertar el desfase en los días de cambio de hora; una hora
 * inexistente (salto de primavera) se desplaza con el desfase previo.
 */
function wallToUtcMs(wallMs: number, timeZone: string): number {
  const first = wallMs - zoneOffsetMs(wallMs, timeZone);
  return wallMs - zoneOffsetMs(first, timeZone);
}

const LOCAL_DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/*
 * Valor de `<input type="datetime-local">` (YYYY-MM-DDTHH:mm[:ss]) en
 * `timeZone` → ISO UTC. null si el formato o la fecha no son válidos.
 */
export function zonedLocalToIso(value: string, timeZone = APP_TIME_ZONE): string | null {
  const match = LOCAL_DATETIME.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1).map((part) => Number(part ?? 0));
  const wall = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(wall);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }
  return new Date(wallToUtcMs(wall, timeZone)).toISOString();
}

/* Medianoche de `YYYY-MM-DD` (+ `addDays`) en `timeZone`, como ISO UTC. Para los filtros de fecha. */
export function zonedMidnightToIso(date: string, addDays = 0, timeZone = APP_TIME_ZONE): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(wallToUtcMs(Date.UTC(year, month - 1, day + addDays), timeZone)).toISOString();
}

const pad = (value: number) => String(value).padStart(2, "0");

/* ISO → valor de `<input type="datetime-local">` en `timeZone` (rellena el formulario de edición). */
export function isoToZonedLocalInput(iso: string | null | undefined, timeZone = APP_TIME_ZONE): string {
  if (!iso) return "";
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return "";
  const p = zonedParts(ms, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/*
 * Formato único de las fechas mostradas (no de los <input> nativos):
 * `dd/mm/aaaa HH:mm` o `dd/mm/aaaa`, en la zona de la aplicación.
 * null si no hay fecha válida. En la interfaz van con `tabular-nums`.
 */
export function formatDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return null;
  const p = zonedParts(ms, APP_TIME_ZONE);
  return `${pad(p.day)}/${pad(p.month)}/${p.year} ${pad(p.hour)}:${pad(p.minute)}`;
}

export function formatDate(iso: string | null | undefined): string | null {
  return formatDateTime(iso)?.slice(0, 10) ?? null;
}

/* ------------------------------------------------------------------ */
/* Semana (panel del admin, Planificación): lunes a domingo en la zona  */
/* de la aplicación. Los días se manejan como `YYYY-MM-DD`.             */
/* ------------------------------------------------------------------ */

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/* Instante → día `YYYY-MM-DD` en `timeZone`. null si no es una fecha válida. */
export function zonedDateKey(
  value: string | number | Date,
  timeZone = APP_TIME_ZONE,
): string | null {
  const ms = new Date(value).getTime();
  if (Number.isNaN(ms)) return null;
  const p = zonedParts(ms, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/* `YYYY-MM-DD` + n días (sin zona: aritmética de calendario). */
export function addDaysToKey(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/* Día de la semana de `YYYY-MM-DD`: 0 = lunes … 6 = domingo. */
export function weekdayIndex(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
}

/* Lunes de la semana que contiene `date`. */
export function startOfWeekKey(date: string): string {
  return addDaysToKey(date, -weekdayIndex(date));
}

/* Los 7 días (lunes → domingo) de la semana que empieza en `monday`. */
export function weekDayKeys(monday: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDaysToKey(monday, index));
}

/*
 * Parámetro `?week=YYYY-MM-DD` → lunes de esa semana. Si falta o no es una
 * fecha válida, la semana de `today`.
 */
export function parseWeekParam(value: string | string[] | undefined, today: string): string {
  return startOfWeekKey(parseDateParam(value, today));
}

/*
 * Parámetro `?date=YYYY-MM-DD` → ese día. Si falta o no es una fecha válida
 * (años 2000–2100), `today`.
 */
export function parseDateParam(value: string | string[] | undefined, today: string): string {
  const raw = Array.isArray(value) ? value[0] : value;
  const match = raw ? DATE_KEY.exec(raw) : null;
  if (match) {
    const [year, month, day] = match.slice(1).map(Number);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      year >= 2000 &&
      year <= 2100 &&
      check.getUTCMonth() === month - 1 &&
      check.getUTCDate() === day
    ) {
      return raw as string;
    }
  }
  return today;
}

const timeFormat = new Intl.DateTimeFormat("es-ES", {
  timeZone: APP_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/* Hora `HH:mm` en la zona de la aplicación. */
export function formatTime(iso: string): string {
  return timeFormat.format(new Date(iso));
}

/* `YYYY-MM-DD` → fecha UTC al mediodía (para formatear el día sin saltos de zona). */
function keyToNoon(date: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

const dayShortFormat = new Intl.DateTimeFormat("es-ES", {
  timeZone: "UTC",
  weekday: "short",
  day: "numeric",
});
const dayLongFormat = new Intl.DateTimeFormat("es-ES", {
  timeZone: "UTC",
  weekday: "long",
  day: "numeric",
  month: "long",
});
const dayMonthFormat = new Intl.DateTimeFormat("es-ES", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
});

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/* «Lun 30». */
export function formatDayShort(date: string): string {
  return capitalize(dayShortFormat.format(keyToNoon(date)).replace(".", "").replace(",", ""));
}

/* «lunes, 30 de noviembre» (etiquetas accesibles). */
export function formatDayLong(date: string): string {
  return dayLongFormat.format(keyToNoon(date));
}

/* «Semana del 30 nov al 6 dic». */
export function formatWeekRange(monday: string): string {
  const fmt = (date: string) => dayMonthFormat.format(keyToNoon(date)).replace(".", "");
  return `Semana del ${fmt(monday)} al ${fmt(addDaysToKey(monday, 6))}`;
}

export type WeekColumn<T> = { date: string; isToday: boolean; items: T[] };

/*
 * Reparte `items` por día (zona de la aplicación) en la semana de `monday`,
 * conservando su orden. Lunes a viernes siempre; sábado y domingo solo si
 * tienen elementos. Lo que cae fuera de la semana se ignora.
 */
export function groupByWeekDay<T>(
  monday: string,
  today: string,
  items: readonly T[],
  getIso: (item: T) => string | null,
  /* true: los 7 días siempre (panel, #41). */
  allDays = false,
): WeekColumn<T>[] {
  const columns = weekDayKeys(monday).map((date) => ({
    date,
    isToday: date === today,
    items: [] as T[],
  }));
  const byDate = new Map(columns.map((column) => [column.date, column]));
  for (const item of items) {
    const iso = getIso(item);
    const key = iso ? zonedDateKey(iso) : null;
    if (key) byDate.get(key)?.items.push(item);
  }
  return allDays ? columns : columns.filter((column, index) => index < 5 || column.items.length > 0);
}

/* Día actual `YYYY-MM-DD` en la zona de la aplicación (llamar en tiempo de petición). */
export function zonedTodayKey(timeZone = APP_TIME_ZONE): string {
  return zonedDateKey(Date.now(), timeZone) as string;
}

/* ------------------------------------------------------------------ */
/* Mes (panel, #41)                                                    */
/* ------------------------------------------------------------------ */

const MONTH_KEY = /^(\d{4})-(\d{2})$/;

/*
 * Parámetro `?month=YYYY-MM` → ese mes. Si falta o no es válido (años
 * 2000–2100), el mes de `today`.
 */
export function parseMonthParam(value: string | string[] | undefined, today: string): string {
  const raw = Array.isArray(value) ? value[0] : value;
  const match = raw ? MONTH_KEY.exec(raw) : null;
  if (match) {
    const [year, month] = match.slice(1).map(Number);
    if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12) return raw as string;
  }
  return today.slice(0, 7);
}

/* `YYYY-MM` de un día `YYYY-MM-DD`. */
export function monthOfKey(date: string): string {
  return date.slice(0, 7);
}

/* Mes `YYYY-MM` desplazado `offset` meses. */
export function addMonthsToKey(month: string, offset: number): string {
  const [year, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, m - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/* Días `YYYY-MM-DD` del mes `YYYY-MM`. */
export function monthDayKeys(month: string): string[] {
  const [year, m] = month.split("-").map(Number);
  const count = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`);
}

const monthFormat = new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", month: "long", year: "numeric" });

/* «Diciembre de 2026». */
export function formatMonth(month: string): string {
  return capitalize(monthFormat.format(keyToNoon(`${month}-01`)));
}

/* Reparte `items` por día del mes (zona de la aplicación), conservando su orden. */
export function groupByMonthDay<T>(
  month: string,
  today: string,
  items: readonly T[],
  getIso: (item: T) => string | null,
): WeekColumn<T>[] {
  const columns = monthDayKeys(month).map((date) => ({ date, isToday: date === today, items: [] as T[] }));
  const byDate = new Map(columns.map((column) => [column.date, column]));
  for (const item of items) {
    const iso = getIso(item);
    const key = iso ? zonedDateKey(iso) : null;
    if (key) byDate.get(key)?.items.push(item);
  }
  return columns;
}

/* «7 dic» (ejes de gráficos, #41). */
export function formatDayMonth(date: string): string {
  return dayMonthFormat.format(keyToNoon(date)).replace(".", "");
}

const monthShortFormat = new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", month: "short" });

/* «Dic» (ejes de gráficos, #41). */
export function formatMonthShort(month: string): string {
  return capitalize(monthShortFormat.format(keyToNoon(`${month}-01`)).replace(".", ""));
}
