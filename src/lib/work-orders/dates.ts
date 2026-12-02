/*
 * Fechas de órdenes (timestamptz en UTC en la BD).
 * - Servidor (tabla y filtros): zona de la aplicación, fija para que el HTML
 *   no dependa de la zona del servidor.
 * - Formularios (cliente): `datetime-local` en la zona del navegador; se envía
 *   en ISO con zona para que el servidor no tenga que adivinarla.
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

/* Diferencia (ms) entre la hora de pared de `timeZone` y UTC en ese instante. */
function zoneOffsetMs(utcMs: number, timeZone: string): number {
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
  const wall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return wall - utcMs;
}

/* Medianoche de `YYYY-MM-DD` (+ `addDays`) en `timeZone`, como ISO UTC. Para los filtros de fecha. */
export function zonedMidnightToIso(date: string, addDays = 0, timeZone = APP_TIME_ZONE): string {
  const [year, month, day] = date.split("-").map(Number);
  const guess = Date.UTC(year, month - 1, day + addDays);
  let utc = guess - zoneOffsetMs(guess, timeZone);
  const corrected = guess - zoneOffsetMs(utc, timeZone);
  if (corrected !== utc) utc = corrected;
  return new Date(utc).toISOString();
}

const pad = (value: number) => String(value).padStart(2, "0");

/* ISO → valor de `<input type="datetime-local">` en la zona del navegador. */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/* Valor de `datetime-local` (hora local del navegador) → ISO UTC; "" si está vacío o no es válido. */
export function localInputToIso(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}
