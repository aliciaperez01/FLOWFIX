/*
 * Fechas de órdenes (timestamptz en UTC en la BD). Todo se interpreta y se
 * muestra en la zona de la aplicación (ARCHITECTURE §4), esté donde esté el
 * navegador o el servidor: tabla, filtros y `datetime-local` de los formularios
 * (el servidor convierte la hora de pared a UTC, con horario de verano).
 */
export const APP_TIME_ZONE = "Europe/Madrid";

const tableFormat = new Intl.DateTimeFormat("es-ES", {
  timeZone: APP_TIME_ZONE,
  dateStyle: "short",
  timeStyle: "short",
});

export function formatScheduled(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : tableFormat.format(date);
}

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
