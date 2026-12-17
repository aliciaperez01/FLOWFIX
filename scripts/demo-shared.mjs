/*
 * Utilidades comunes de los scripts de datos y usuarios de demo (Issue #102).
 * Variables (del entorno de la terminal, no lee archivos): NEXT_PUBLIC_SUPABASE_URL y
 * SUPABASE_SERVICE_ROLE_KEY, como scripts/clean-photo-orphans.mjs. Nunca imprime la clave.
 */
import { randomBytes, randomInt } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export const TZ = "Europe/Madrid";
/* Dominio inventado y reservado (RFC 2606): no existe ni recibe correo. */
export const EMAIL_DOMAIN = "flowfix.example";

export function connect() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno.");
    process.exit(1);
  }
  let host;
  try {
    host = new URL(url).host;
  } catch {
    console.error("NEXT_PUBLIC_SUPABASE_URL no es una URL válida.");
    process.exit(1);
  }
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  return {
    host,
    supabase: createClient(url, key, options),
    /* Cliente desechable para iniciar sesión como otro usuario sin tocar el de service_role. */
    newAuthClient: () => createClient(url, key, options),
  };
}

export function fail(step, error) {
  console.error(`Error al ${step}: ${error?.message ?? error}`);
  process.exit(1);
}

/* Lanza si la respuesta de supabase-js trae error; devuelve data. */
export function must(step, { data, error }) {
  if (error) throw new Error(`${step}: ${error.message}`);
  return data;
}

export async function count(supabase, table, filter = (q) => q) {
  const { count: n, error } = await filter(supabase.from(table).select("*", { count: "exact", head: true }));
  if (error) fail(`contar ${table}`, error);
  return n ?? 0;
}

/* Admin principal (RN-12): autor de todo lo que cargan los scripts. */
export async function findOwner(supabase) {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("is_owner", true)
    .eq("role", "admin")
    .eq("is_active", true);
  if (error) fail("buscar el admin principal", error);
  if (data.length !== 1) {
    console.error(`Se esperaba un admin principal activo (is_owner) y hay ${data.length}. No se hace nada.`);
    process.exit(1);
  }
  return data[0];
}

/* Contraseña aleatoria fuerte: 32 caracteres base64url (192 bits) más una
   minúscula, una mayúscula, un dígito y un símbolo (política de Supabase Auth),
   insertados en posiciones aleatorias. */
export function randomPassword() {
  let pwd = randomBytes(24).toString("base64url");
  const sets = [
    "abcdefghijklmnopqrstuvwxyz",
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "0123456789",
    "!@#$%^&*()_+-=[]{};:,./?~",
  ];
  for (const set of sets) {
    const ch = set[randomInt(set.length)];
    const at = randomInt(pwd.length + 1);
    pwd = pwd.slice(0, at) + ch + pwd.slice(at);
  }
  return pwd;
}

// ---------------------------------------------------------------------------
// Fechas en Europe/Madrid. Un día de calendario se representa como "YYYY-MM-DD".
// ---------------------------------------------------------------------------
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const partsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});

/* Día de calendario en Madrid de un instante. */
export function madridDay(instant = new Date()) {
  return dayFmt.format(instant);
}

function offsetMs(instant) {
  const p = Object.fromEntries(partsFmt.formatToParts(instant).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/* Instante de la hora local de Madrid "HH:MM" del día dado (equivale a (d + hh) at time zone TZ). */
export function at(day, hhmm) {
  const [y, m, d] = day.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  let t = guess - offsetMs(new Date(guess));
  t = guess - offsetMs(new Date(t));
  return new Date(t);
}

export function addDays(day, n) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/* 1 = lunes … 7 = domingo. */
export function isoDow(day) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
}

export function monday(day) {
  return addDays(day, 1 - isoDow(day));
}

/* n-ésimo día laborable desde hoy; wd(0) = hoy, o el lunes si hoy es fin de semana (como el seed). */
export function wd(n, now = new Date()) {
  let d = madridDay(now);
  let k = Math.abs(n);
  const step = n < 0 ? -1 : 1;
  if (n >= 0) while (isoDow(d) > 5) d = addDays(d, 1);
  while (k > 0) {
    d = addDays(d, step);
    if (isoDow(d) <= 5) k -= 1;
  }
  return d;
}

export const hours = (n) => n * 3600 * 1000;
export const plus = (instant, ms) => new Date(instant.getTime() + ms);
export const min = (...xs) => new Date(Math.min(...xs.map((x) => x.getTime())));
export const max = (...xs) => new Date(Math.max(...xs.map((x) => x.getTime())));
