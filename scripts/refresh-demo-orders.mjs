#!/usr/bin/env node
/*
 * Renueva las órdenes de demo (DEPLOY §3): cierra las abiertas creadas por el admin principal
 * (completa las que están en curso y cancela las no iniciadas) y crea otras desde hoy, o desde
 * --from, hasta un mes después. Completa también el historial de las 4 semanas anteriores.
 * No borra nada (RN-06) ni toca las órdenes de otros autores. Se puede repetir.
 *
 * El plan se calcula en memoria con las reglas de RN-09 (turno con excepciones, 40 h por semana,
 * 2 días libres) y sin solapar a un técnico; la base de datos lo vuelve a comprobar todo.
 * Como en load-demo-data.mjs, en work_order_history el autor es el admin principal; la actividad
 * del técnico (status_change) se registra a su nombre. Las fechas de work_order_history son
 * siempre las de la carga: las pone un trigger y la tabla es de solo inserción (RN-04).
 *
 * Sin --apply solo lee y muestra el plan. Variables: NEXT_PUBLIC_SUPABASE_URL y
 * SUPABASE_SERVICE_ROLE_KEY (del entorno; no imprime la clave).
 * Uso: node scripts/refresh-demo-orders.mjs [--from AAAA-MM-DD] [--apply]
 */
import { randomUUID } from "node:crypto";
import * as D from "./demo-data.mjs";
import {
  addDays, at, connect, fail, findOwner, hours, isoDow, madridDay, max, min, monday, must, plus,
} from "./demo-shared.mjs";

const MINUTE = 60000;
const MAX_WEEK_HOURS = 40;
const MIN_REST_DAYS = 2;
const HISTORY_DAYS = 28;
const COMPLETED_PER_DAY = 3;
const DEMO_COMPLETED_PER_WEEK = 3;
const IN_PROGRESS_TODAY = 3;
/* Pendientes sin técnico: días desde la primera fecha (null = sin fecha). */
const PENDING_OFFSETS = [1, 3, 6, 10, 17, null];
const SHIFT_HOURS = { morning: ["07:00", "15:00"], afternoon: ["14:00", "22:00"] };
const TYPES_BY_SPECIALTY = {
  "Climatización": ["hvac"],
  "Calefacción": ["hvac"],
  "Electricidad": ["electrical"],
  "Fontanería": ["plumbing"],
  "Telecomunicaciones": ["telecom"],
  "Ascensores": ["maintenance"],
};
const STATUS_LABEL = { completed: "completadas", in_progress: "en curso", assigned: "asignadas", pending: "pendientes" };

const now = new Date();
const today = madridDay(now);
const { apply, from } = readArgs(process.argv.slice(2));
const firstDay = from ?? today;
const lastDay = nextMonth(firstDay);
const { host, supabase } = connect();

// ---------------------------------------------------------------------------
// Lectura
// ---------------------------------------------------------------------------
const owner = await findOwner(supabase);
const ORDER_FIELDS =
  "id, code, status, created_by, technician_id, scheduled_start, scheduled_end, started_at, completed_at, resolution_notes";
const [orderRows, techRows, shiftRows, exceptionRows, clients, services] = await Promise.all([
  readAll("work_orders", ORDER_FIELDS, (q) => q.neq("status", "cancelled")),
  readAll("technicians", "id, specialty, profile_id, profiles!inner(full_name, is_active, is_demo)", (q) => q.eq("is_active", true)),
  readAll("technician_shifts", "id, technician_id, weekday, shift"),
  readAll("shift_exceptions", "id, technician_id, date, kind, shift"),
  readAll("clients", "id, name", (q) => q.eq("is_active", true)),
  readAll("services", "id, name, unit_price_cents, vat_rate", (q) => q.eq("is_active", true)),
]);

const profileByTech = new Map(techRows.map((t) => [t.id, t.profile_id]));
const weekShifts = new Map(shiftRows.map((s) => [`${s.technician_id}|${s.weekday}`, s.shift]));
const exceptions = new Map(exceptionRows.map((e) => [`${e.technician_id}|${e.date}`, e]));
const techs = techRows
  .filter((t) => t.profiles.is_active)
  .map((t) => ({ id: t.id, specialty: t.specialty, isDemo: t.profiles.is_demo }));
const clientByName = new Map(clients.map((c) => [c.name, c]));
const serviceByName = new Map(services.map((s) => [s.name, s]));

/* Se excluyen las obras de varios días, las canceladas y las que solo tienen sentido en su fecha. */
const templates = [...D.originalOrders, ...D.plannedOrders.map((o) => ({ ...o, type: D.orderType(o.n) }))]
  .filter((o) => o.status !== "cancelled" && !o.span && !(o.n in D.weekendOffsets))
  .map((o) => ({ ...o, dur: o.dur ?? 2 }));

const toClose = orderRows
  .filter((o) => o.created_by === owner.id && ["pending", "assigned", "in_progress"].includes(o.status))
  .map((o) => ({ ...o, to: o.status === "in_progress" ? "completed" : "cancelled" }));
for (const o of toClose) {
  if (o.to !== "completed") continue;
  /* Fin previsto si ya pasó; si no, ahora (sin valor, lo fija el trigger con el reloj de la BD). */
  const end = o.scheduled_end ? new Date(o.scheduled_end) : null;
  o.completedAt = end && end < plus(now, -MINUTE) && end > new Date(o.started_at) ? end : null;
}
const foreignOpen = orderRows.filter((o) => o.created_by !== owner.id && o.status !== "completed").length;

let plan = buildPlan(toClose);

console.log(`Destino: ${host}`);
console.log(`Autor (admin principal): ${owner.full_name}`);
console.log(`Cerraría ${toClose.length} órdenes abiertas suyas: completa ${countBy(toClose, "to", "completed")} · cancela ${countBy(toClose, "to", "cancelled")}`);
console.log(`Órdenes abiertas de otros autores (no se tocan): ${foreignOpen}`);
const isPast = (o) => o.status === "completed";
const history = plan.filter(isPast);
const open = plan.filter((o) => !isPast(o));
console.log(`Historial: crearía ${history.length} completadas (máximo ${COMPLETED_PER_DAY} por día laborable, contando las que ya hay):`);
printWeeks(history, ["completed"]);
const openStatuses = ["in_progress", "assigned", "pending"];
console.log(`Abiertas: crearía ${open.length} (${summary(open, openStatuses)}), del ${firstDay} al ${lastDay}:`);
printWeeks(open, openStatuses);
const demo = techs.find((t) => t.isDemo);
console.log(demo
  ? `Para el técnico de demo: ${open.filter((o) => o.tech?.id === demo.id).length} abiertas · ${history.filter((o) => o.tech?.id === demo.id).length} completadas`
  : "Aviso: no hay técnico de demo activo.");
if (techs.length === 0 || clients.length === 0) {
  console.error("Faltan técnicos o clientes activos: carga antes los datos (load-demo-data.mjs). No se hace nada.");
  process.exit(1);
}
if (services.length === 0) console.log("Aviso: no hay servicios activos; las órdenes irían sin líneas (sin ganancias).");
if (!apply) {
  console.log(`Simulación: no se ha cambiado nada. Para aplicarlo: node scripts/refresh-demo-orders.mjs${from ? ` --from ${from}` : ""} --apply`);
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Escritura: orden a orden; si la base de datos rechaza una, se informa y se sigue
// ---------------------------------------------------------------------------
const rejected = [];
const logs = [];
const closed = [];
for (const o of toClose) {
  try {
    const values = { status: o.to };
    if (o.to === "completed") {
      if (o.completedAt) values.completed_at = o.completedAt.toISOString();
      values.resolution_notes = o.resolution_notes?.trim() || "Trabajo terminado y comprobado con el cliente.";
    }
    const rows = must(`cerrar ${o.code}`, await supabase.from("work_orders")
      .update(values).eq("id", o.id).eq("status", o.status).select("id"));
    if (rows.length === 0) throw new Error(`cerrar ${o.code}: ha cambiado mientras tanto`);
    closed.push(o);
    logs.push(o.to === "completed"
      ? techLog(o.technician_id, o.id, o.code, "in_progress", "completed", o.completedAt ?? now)
      : ownerLog("cancel", o.id, { code: o.code, from_status: o.status }));
  } catch (error) {
    rejected.push(error.message);
  }
}
/* Las que no se han podido cerrar siguen ocupando a su técnico. */
if (closed.length < toClose.length) plan = buildPlan(closed);

const created = [];
for (const o of plan) {
  let code = null;
  try {
    code = must(`crear «${o.title}» (${o.day ?? "sin fecha"})`, await supabase.from("work_orders").insert({
      id: o.id, client_id: o.client.id, technician_id: o.tech?.id ?? null, title: o.title,
      description: o.description, priority: o.priority, type: o.type,
      status: o.tech ? "assigned" : "pending",
      scheduled_start: o.start?.toISOString() ?? null, scheduled_end: o.end?.toISOString() ?? null,
      created_by: owner.id, created_at: o.createdAt.toISOString(),
    }).select("code").single()).code;
    const real = { ...o, status: o.tech ? "assigned" : "pending" };
    created.push(real);
    logs.push(ownerLog("create", o.id, { code }, o.createdAt));
    if (o.lines.length) {
      must(`poner líneas a ${code}`, await supabase.from("work_order_lines")
        .insert(o.lines.map((l) => ({ ...l, work_order_id: o.id }))));
    }
    if (o.startedAt) {
      must(`iniciar ${code}`, await supabase.from("work_orders")
        .update({ status: "in_progress", started_at: o.startedAt.toISOString() }).eq("id", o.id));
      real.status = "in_progress";
      logs.push(techLog(o.tech.id, o.id, code, "assigned", "in_progress", o.startedAt));
    }
    if (o.completedAt) {
      must(`completar ${code}`, await supabase.from("work_orders").update({
        status: "completed", completed_at: o.completedAt.toISOString(), resolution_notes: o.notes,
      }).eq("id", o.id));
      real.status = "completed";
      logs.push(techLog(o.tech.id, o.id, code, "in_progress", "completed", o.completedAt));
    }
  } catch (error) {
    rejected.push(error.message);
  }
}

const warnings = [];
for (const rows of chunks(logs)) {
  const { error } = await supabase.from("activity_logs").insert(rows);
  if (error) warnings.push(`no se pudo registrar parte de la actividad (${error.message})`);
}
/* Sin leer quedan solo los avisos de las órdenes asignadas de la próxima semana. */
const soon = at(addDays(firstDay, 7), "00:00");
const readIds = [
  ...closed.map((o) => o.id),
  ...created.filter((o) => o.tech && !isPast(o) && (o.status !== "assigned" || o.start >= soon)).map((o) => o.id),
];
for (const ids of chunks(readIds)) {
  const { error } = await supabase.from("notifications")
    .update({ read_at: new Date().toISOString() }).in("work_order_id", ids).is("read_at", null);
  if (error) warnings.push(`no se pudo marcar como leída parte de los avisos (${error.message})`);
}

/* Los avisos del historial, con la fecha de su orden. */
for (const o of created.filter(isPast)) {
  const { error } = await supabase.from("notifications").update({
    created_at: plus(o.createdAt, 10 * MINUTE).toISOString(), read_at: plus(o.createdAt, hours(2)).toISOString(),
  }).eq("work_order_id", o.id);
  if (error) warnings.push(`no se pudo fechar parte de los avisos (${error.message})`);
}

console.log("Resultado:");
console.log(`  Cerradas: ${closed.length} (completadas ${countBy(closed, "to", "completed")} · canceladas ${countBy(closed, "to", "cancelled")})`);
console.log(`  Creadas: ${created.length} (${summary(created)})`);
for (const w of [...new Set(warnings)]) console.log(`  Aviso: ${w}`);
if (rejected.length) {
  console.error(`  Rechazadas por la base de datos: ${rejected.length}`);
  for (const r of rejected) console.error(`    · ${r}`);
}
process.exit(rejected.length ? 1 : 0);

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------
function buildPlan(closing) {
  const random = seededRandom(today);
  const closingById = new Map(closing.map((o) => [o.id, o]));
  const busy = new Map(techs.map((t) => [t.id, []]));
  const openByDay = new Map();
  const completedByDay = new Map();
  const doneByTechWeek = new Map();
  for (const o of orderRows) {
    const closeTo = closingById.get(o.id);
    if (closeTo?.to === "cancelled") continue;
    const completedAt = o.completed_at ?? (closeTo ? closeTo.completedAt ?? now : null);
    if (completedAt) {
      const day = madridDay(new Date(completedAt));
      completedByDay.set(day, (completedByDay.get(day) ?? 0) + 1);
      const key = `${o.technician_id}|${monday(day)}`;
      doneByTechWeek.set(key, (doneByTechWeek.get(key) ?? 0) + 1);
    }
    if (!o.scheduled_start) continue;
    const start = new Date(o.scheduled_start);
    const end = o.scheduled_end ? new Date(o.scheduled_end) : null;
    if (!completedAt) {
      const day = madridDay(start);
      openByDay.set(day, (openByDay.get(day) ?? 0) + 1);
    }
    busy.get(o.technician_id)?.push({ start, end });
  }

  const used = new Map();
  const orders = [];

  function pickTemplate(type, day) {
    const urgentOk = day !== null && day <= addDays(firstDay, 2);
    const pool = templates.filter((t) => (type === null || type.includes(t.type)) && (urgentOk || t.priority !== "urgent"));
    const fewest = Math.min(...pool.map((t) => used.get(t.n) ?? 0));
    return pick(pool.filter((t) => (used.get(t.n) ?? 0) === fewest), random);
  }
  function add(template, { tech = null, day = null, start = null, end = null, status }) {
    used.set(template.n, (used.get(template.n) ?? 0) + 1);
    const client = clientByName.get(D.clients.find((c) => c.n === template.client)?.name) ?? pick(clients, random);
    const order = {
      id: randomUUID(), title: template.title, description: template.description, priority: template.priority,
      type: template.type, client, tech, day, start, end, status, createdAt: now, lines: tech ? linesFor(template, start, end) : [],
      notes: template.notes ?? "Trabajo terminado y comprobado con el cliente.",
    };
    if (status === "completed") {
      order.createdAt = plus(start, -2 * hours(24));
      order.startedAt = plus(start, Math.floor(random() * 4) * 5 * MINUTE);
      order.completedAt = plus(end, -Math.floor(random() * 4) * 5 * MINUTE);
    } else if (status === "in_progress") {
      order.createdAt = plus(start, -hours(24));
      order.startedAt = min(plus(start, 5 * MINUTE), plus(now, -MINUTE));
    }
    if (tech) busy.get(tech.id).push({ start, end });
    orders.push(order);
  }
  /* Asigna una orden ese día al primer técnico con hueco. slots(técnico, turno, duración) → inicios posibles. */
  function schedule(day, status, candidates, slots) {
    for (const tech of candidates) {
      const win = shiftWindow(tech.id, day);
      if (!win || restDays(tech.id, day) < MIN_REST_DAYS) continue;
      const template = pickTemplate(TYPES_BY_SPECIALTY[tech.specialty] ?? null, day);
      for (const dur of [template.dur, 2, 1]) {
        const free = slots(win, hours(dur)).filter((start) => {
          const end = plus(start, hours(dur));
          return busy.get(tech.id).every((b) => start >= (b.end ?? plus(b.start, hours(1))) || end <= b.start)
            && weekHours(tech.id, day, [...busy.get(tech.id), { start, end }]) <= MAX_WEEK_HOURS;
        });
        if (free.length === 0) continue;
        const start = status === "in_progress" ? free.at(-1) : pick(free, random);
        add(template, { tech, day, start, end: plus(start, hours(dur)), status });
        return true;
      }
    }
    return false;
  }
  /* Primero los que menos órdenes llevan ese día y menos horas esa semana. */
  function byLoad(day, pool = techs) {
    const load = (t) => busy.get(t.id).filter((b) => madridDay(b.start) === day).length * 100
      + weekHours(t.id, day, busy.get(t.id));
    return pool.map((t) => [load(t), random(), t]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
  }
  const demoFirst = (list) => [...list].sort((a, b) => Number(b.isDemo) - Number(a.isDemo));
  const anyHour = (win, dur) => grid(win.start, plus(win.end, -dur), 60);
  const afterNow = (win, dur) => anyHour(win, dur).filter((s) => s > now);

  // Historial: completadas en los laborables de las 4 semanas anteriores, sin contar hoy.
  const pastDays = [];
  for (let d = addDays(today, -HISTORY_DAYS); d < today; d = addDays(d, 1)) if (isoDow(d) <= 5) pastDays.push(d);
  function complete(day, candidates) {
    if ((completedByDay.get(day) ?? 0) >= COMPLETED_PER_DAY || !schedule(day, "completed", candidates, anyHour)) return false;
    completedByDay.set(day, (completedByDay.get(day) ?? 0) + 1);
    return true;
  }
  /* Primero el técnico de demo, mejor en días alternos de su turno. */
  for (const t of techs.filter((x) => x.isDemo)) {
    for (const week of new Set(pastDays.map(monday))) {
      const days = weekDays(week).filter((d) => shiftWindow(t.id, d));
      let done = doneByTechWeek.get(`${t.id}|${week}`) ?? 0;
      for (const d of [...days.filter((_, i) => i % 2 === 0), ...days.filter((_, i) => i % 2 === 1)]) {
        if (done < DEMO_COMPLETED_PER_WEEK && pastDays.includes(d) && complete(d, [t])) done++;
      }
    }
  }
  for (const d of pastDays) while (complete(d, byLoad(d, techs.filter((t) => !t.isDemo))));

  // En curso hoy: turnos ya empezados, antes los que aún no han terminado.
  const started = techs.filter((t) => shiftWindow(t.id, today)?.start < now);
  const current = started.filter((t) => shiftWindow(t.id, today).end > now);
  let inProgress = 0;
  for (let i = 0; firstDay === today && i < IN_PROGRESS_TODAY; i++) {
    const free = (list) => demoFirst(byLoad(today, list)).filter((t) => !orders.some((o) => o.tech === t && o.status === "in_progress"));
    const slots = (win, dur) => grid(win.start, min(plus(win.end, -dur), now), 30);
    if (schedule(today, "in_progress", [...free(current), ...free(started.filter((t) => !current.includes(t)))], slots)) inProgress++;
  }

  // Asignadas: 4–6 por laborable y 1–2 en fin de semana, contando las abiertas de otros autores.
  for (let d = firstDay; d <= lastDay; d = addDays(d, 1)) {
    const weekend = isoDow(d) > 5;
    const target = weekend ? 1 + Math.floor(random() * 2) : 4 + Math.floor(random() * 3);
    const slots = d === today ? afterNow : anyHour;
    let left = target - (openByDay.get(d) ?? 0) - (d === today ? inProgress : 0);
    /* El técnico de demo, el primer día y en días alternos de su turno. */
    for (const t of techs.filter((x) => x.isDemo)) {
      const shiftDays = weekDays(d).filter((x) => shiftWindow(t.id, x));
      if ((d === firstDay || shiftDays.indexOf(d) % 2 === 0) && schedule(d, "assigned", [t], slots)) left--;
    }
    while (left > 0 && schedule(d, "assigned", byLoad(d), slots)) left--;
  }

  // Pendientes sin técnico.
  for (const off of PENDING_OFFSETS) {
    let day = off === null ? null : addDays(firstDay, off);
    while (day && isoDow(day) > 5) day = addDays(day, 1);
    const template = pickTemplate(null, day);
    const start = day && at(day, `${9 + Math.floor(random() * 4)}:00`);
    add(template, { day, start, end: start && plus(start, hours(template.dur)), status: "pending" });
  }
  return orders;
}

/* Turno de un técnico un día: la excepción manda sobre la semana tipo; null = libre. */
function shiftWindow(techId, day) {
  const exception = exceptions.get(`${techId}|${day}`);
  const shift = exception ? (exception.kind === "extra" ? exception.shift : null) : weekShifts.get(`${techId}|${isoDow(day)}`);
  if (!shift) return null;
  const [from, to] = SHIFT_HOURS[shift];
  return { start: at(day, from), end: at(day, to) };
}
function weekDays(day) {
  return Array.from({ length: 7 }, (_, i) => addDays(monday(day), i));
}
function restDays(techId, day) {
  return weekDays(day).filter((d) => !shiftWindow(techId, d)).length;
}
/* Como technician_week_hours: horas dentro de turno; una orden sin fin cuenta 1 h. */
function weekHours(techId, day, intervals) {
  const days = weekDays(day);
  const windows = days.map((d) => shiftWindow(techId, d)).filter(Boolean);
  let total = 0;
  for (const { start, end } of intervals) {
    if (!end) {
      if (days.includes(madridDay(start))) total += hours(1);
      continue;
    }
    for (const w of windows) total += Math.max(0, min(end, w.end) - max(start, w.start));
  }
  return total / hours(1);
}

/* Diagnóstico y mano de obra, o el servicio propio del trabajo si lo hay en el catálogo. */
function linesFor(template, start, end) {
  const own = D.orderLines.filter((l) => l.order === template.n);
  const wanted = own.length
    ? own.map((l) => [l.service, l.quantity])
    : [[1, 1], [2, (end - start) / hours(1)]];
  return wanted
    .map(([n, quantity]) => ({ service: serviceByName.get(D.services.find((s) => s.n === n).name), quantity }))
    .filter((l) => l.service)
    .map(({ service, quantity }, i) => ({
      service_id: service.id, description: service.name, quantity,
      unit_price_cents: service.unit_price_cents, vat_rate: service.vat_rate, position: i + 1,
    }));
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
function readArgs(args) {
  const usage = "Uso: node scripts/refresh-demo-orders.mjs [--from AAAA-MM-DD] [--apply]";
  const exit = (message) => {
    console.error(`${message}\n${usage}`);
    process.exit(1);
  };
  const out = { apply: false, from: null };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--apply") out.apply = true;
    else if (args[i] === "--from") {
      const day = args[++i] ?? "";
      const real = /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) && addDays(day, 0) === day;
      if (!real) exit(`--from necesita una fecha real con formato AAAA-MM-DD (recibido: «${day}»).`);
      if (day < today) exit(`--from no puede ser anterior a hoy (${today}).`);
      out.from = day;
    } else exit(`Opción desconocida: ${args[i]}`);
  }
  return out;
}
async function readAll(table, fields, filter = (q) => q) {
  const size = 1000;
  const rows = [];
  for (;;) {
    const { data, error } = await filter(supabase.from(table).select(fields)).order("id").range(rows.length, rows.length + size - 1);
    if (error) fail(`leer ${table}`, error);
    rows.push(...data);
    if (data.length < size) return rows;
  }
}
/* Mismo día del mes siguiente (o su último día si no existe). */
function nextMonth(day) {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
}
/* Aleatorio repetible (mulberry32): el mismo día, la simulación y --apply dan el mismo plan. */
function seededRandom(text) {
  let seed = [...text].reduce((acc, c) => Math.imul(acc ^ c.charCodeAt(0), 16777619), 2166136261);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function pick(list, random) {
  return list[Math.floor(random() * list.length)];
}
function grid(from, to, minutes) {
  const out = [];
  for (let t = from; t <= to; t = plus(t, minutes * MINUTE)) out.push(t);
  return out;
}
function chunks(list, size = 100) {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
}
function countBy(list, key, value) {
  return list.filter((x) => x[key] === value).length;
}
function summary(list, statuses = Object.keys(STATUS_LABEL)) {
  return statuses.map((s) => `${STATUS_LABEL[s]} ${countBy(list, "status", s)}`).join(" · ");
}
function printWeeks(list, statuses) {
  const weeks = [...new Set(list.filter((o) => o.day).map((o) => monday(o.day)))].sort();
  for (const w of weeks) {
    console.log(`  Semana del ${w}: ${summary(list.filter((o) => o.day && monday(o.day) === w), statuses)}`);
  }
  const undated = list.filter((o) => !o.day);
  if (undated.length) console.log(`  Sin fecha: ${summary(undated, statuses)}`);
}
function ownerLog(action, orderId, details, when = now) {
  return { actor_id: owner.id, action, entity_type: "work_order", entity_id: orderId, details, created_at: when.toISOString() };
}
function techLog(techId, orderId, code, from, to, when) {
  return { ...ownerLog("status_change", orderId, { code, from, to }, when), actor_id: profileByTech.get(techId) ?? owner.id };
}
