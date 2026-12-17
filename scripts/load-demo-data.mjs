#!/usr/bin/env node
/*
 * Carga única de los datos de demostración en un proyecto sin datos (Issue #102; DEPLOY §3).
 * Los mismos datos inventados de supabase/seed.sql (scripts/demo-data.mjs): 12 técnicos con
 * cuenta (contraseña aleatoria que no se muestra ni se guarda), sus turnos, 25 clientes,
 * servicios, órdenes con fechas relativas a hoy, líneas, presupuestos, avisos y actividad.
 * Autor de todo: el admin principal (is_owner).
 *
 * Sin --apply solo simula: muestra el destino y qué crearía. Con --apply carga. Se niega si ya
 * hay técnicos, clientes o servicios.
 *
 * Escribe con service_role por la API, con todos los triggers activos (RN-01…RN-11).
 * started_at y completed_at son los del seed: work_orders_a_stamp_status_times respeta los que
 * trae service_role (migración 20261217300000). Diferencia con el seed, que simula la sesión de
 * cada técnico:
 *  · En work_order_history el autor de cada cambio es el admin principal (no hay sesión de
 *    técnico); la actividad del técnico (status_change) sí se registra a su nombre.
 *
 * Variables: NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (no imprime la clave).
 * Uso: node scripts/load-demo-data.mjs [--apply]
 */
import { randomUUID } from "node:crypto";
import * as D from "./demo-data.mjs";
import {
  EMAIL_DOMAIN, addDays, at, connect, count, findOwner, hours, isoDow, madridDay, max,
  min, monday, must, plus, randomPassword, wd,
} from "./demo-shared.mjs";

const apply = process.argv.includes("--apply");
const { host, supabase } = connect();
const now = new Date();
const nowMinute = new Date(Math.floor(now.getTime() / 60000) * 60000);
const DAY = hours(24);

// ---------------------------------------------------------------------------
// Plan (todo en memoria antes de escribir)
// ---------------------------------------------------------------------------
const today = madridDay(now);
const thisMonday = monday(today);
const techEmail = (n) => `tecnico${n}@${EMAIL_DOMAIN}`;

/* Primer día de un bloque de 1 + span laborables en la misma semana (pg_temp.wd_block). */
function wdBlock(n, span) {
  const d = wd(n, now);
  return addDays(d, -Math.max(isoDow(d) + span - 5, 0));
}
/* Inicio «hace rel horas» dentro del turno de mañana de wd(0) (pg_temp.in_shift_ago). */
function inShiftAgo(rel, dur) {
  const day = wd(0, now);
  return min(max(plus(nowMinute, -hours(rel)), at(day, "07:00")), plus(at(day, "15:00"), -hours(dur)));
}
/* Día laborable de esta semana cuya franja 09:00–12:00 ya terminó (pg_temp.done_day). */
function doneDay() {
  for (let d = today; d >= thisMonday; d = addDays(d, -1)) {
    if (isoDow(d) <= 5 && at(d, "12:00") <= now) return d;
  }
  return thisMonday;
}

const orders = [];
for (const o of D.originalOrders) {
  let start = null;
  let end = null;
  if (o.n === 1) [start, end] = [plus(now, DAY), plus(now, DAY + hours(2))];
  if (o.n === 2) [start, end] = [at(wd(1, now), "09:00"), at(wd(1, now), "11:00")];
  if (o.n === 3) [start, end] = [inShiftAgo(1, 2), plus(inShiftAgo(1, 2), hours(2))];
  if (o.n === 4) [start, end] = [at(doneDay(), "09:00"), at(doneDay(), "12:00")];
  orders.push({ ...o, start, end, createdAt: now });
}
for (const o of D.plannedOrders) {
  let start = null;
  let end = null;
  if (o.n in D.weekendOffsets) {
    start = at(addDays(thisMonday, D.weekendOffsets[o.n]), o.hh);
    end = plus(start, hours(o.dur));
  } else if (o.rel !== null) {
    start = inShiftAgo(o.rel, o.dur);
  } else if (o.off !== null && o.span > 0) {
    start = at(wdBlock(o.off, o.span), o.hh);
    end = at(addDays(wdBlock(o.off, o.span), o.span), "15:00");
  } else if (o.off !== null) {
    start = at(wd(o.off, now), o.hh);
  }
  if (start && !end) end = plus(start, hours(o.dur));
  const createdAt = plus(min(start ?? now, now), -((o.n % 5) + 1) * DAY);
  orders.push({ ...o, type: D.orderType(o.n), start, end, createdAt });
}
/* Horas reales de inicio y cierre (como el seed): unos minutos tras lo previsto, nunca futuras. */
const MINUTE = 60000;
for (const o of orders) {
  o.id = randomUUID();
  if (o.status !== "in_progress" && o.status !== "completed") continue;
  if (o.n === 3) {
    o.startedAt = min(plus(o.start, 30 * MINUTE), now);
  } else if (o.n === 4) {
    /* pg_temp.done_started: 5 min tras lo previsto, nunca futuro ni anterior al lunes. */
    o.startedAt = min(plus(o.start, 5 * MINUTE), max(plus(now, -20 * MINUTE), at(thisMonday, "00:00")));
    o.completedAt = min(plus(o.end, -10 * MINUTE), now);
  } else {
    o.startedAt = min(plus(o.start, ((o.n % 3) * 10 + 5) * MINUTE), now);
    if (o.status === "completed") o.completedAt = plus(o.end, -(o.n % 3) * 10 * MINUTE);
  }
}
const orderByN = new Map(orders.map((o) => [o.n, o]));

const quotes = D.quotes.map((q) => {
  let c;
  let s = null;
  let d = null;
  if (q.orderN !== null) {
    const wo = orderByN.get(q.orderN);
    d = plus(wo.createdAt, -hours(1));
    s = plus(wo.createdAt, -3 * DAY);
    c = plus(wo.createdAt, -4 * DAY);
  } else {
    const base = plus(nowMinute, -q.age * DAY);
    c = plus(base, -hours(2));
    if ((q.status === "sent" || q.status === "rejected") && !q.fromDraft) s = plus(base, DAY);
    if (q.status === "rejected") d = plus(base, 5 * DAY);
  }
  if (s) s = min(s, plus(now, -hours(1)));
  if (d) d = min(d, now);
  return { ...q, id: randomUUID(), c, s, d };
}).sort((a, b) => a.c - b.c);

const byStatus = orders.reduce((acc, o) => ({ ...acc, [o.status]: (acc[o.status] ?? 0) + 1 }), {});
const shiftRows = D.technicians.reduce((acc, t) => acc + (7 - t.rest.length), 0);

// ---------------------------------------------------------------------------
// Comprobaciones previas y simulación
// ---------------------------------------------------------------------------
const owner = await findOwner(supabase);
const existing = {
  technicians: await count(supabase, "technicians"),
  clients: await count(supabase, "clients"),
  services: await count(supabase, "services"),
};

console.log(`Destino: ${host}`);
console.log(`Autor (admin principal): ${owner.full_name}`);
console.log(`Ya existen: ${existing.technicians} técnicos · ${existing.clients} clientes · ${existing.services} servicios`);
console.log("Se crearían:");
console.log(`  ${D.technicians.length} técnicos con cuenta (${techEmail(1)} … ${techEmail(D.technicians.length)}; contraseña aleatoria no mostrada)`);
console.log(`  ${shiftRows} turnos de semana tipo y ${D.shiftExceptions.length} excepciones`);
console.log(`  ${D.clients.length} clientes · ${D.services.length} servicios`);
console.log(`  ${orders.length} órdenes (${Object.entries(byStatus).map(([k, v]) => `${k} ${v}`).join(", ")}) · ${D.orderLines.length} líneas`);
console.log(`  ${quotes.length} presupuestos con sus líneas`);

if (existing.technicians > 0 || existing.clients > 0 || existing.services > 0) {
  console.error("El proyecto ya tiene técnicos, clientes o servicios: la carga es solo para un proyecto vacío. No se hace nada.");
  process.exit(1);
}
if (!apply) {
  console.log("Simulación: no se ha cambiado nada. Para cargar: node scripts/load-demo-data.mjs --apply");
  process.exit(0);
}

// ---------------------------------------------------------------------------
// 1. Técnicos: cuenta Auth + perfil + ficha + semana tipo (se deshace si falla)
// ---------------------------------------------------------------------------
const createdUsers = [];
const techByN = new Map();
try {
  for (const t of D.technicians) {
    const { data, error } = await supabase.auth.admin.createUser({
      email: techEmail(t.n),
      password: randomPassword(),
      email_confirm: true,
      user_metadata: { full_name: t.fullName },
    });
    if (error) throw new Error(`crear la cuenta ${techEmail(t.n)}: ${error.message}`);
    createdUsers.push(data.user.id);
    techByN.set(t.n, { profileId: data.user.id, id: randomUUID(), ...t });
  }
  const techs = [...techByN.values()];
  must("crear perfiles", await supabase.from("profiles").insert(
    techs.map((t) => ({ id: t.profileId, full_name: t.fullName, role: "technician" })),
  ));
  must("crear fichas de técnico", await supabase.from("technicians").insert(
    techs.map((t) => ({ id: t.id, profile_id: t.profileId, phone: t.phone, specialty: t.specialty })),
  ));
  must("crear turnos", await supabase.from("technician_shifts").insert(
    techs.flatMap((t) => [1, 2, 3, 4, 5, 6, 7]
      .filter((w) => !t.rest.includes(w))
      .map((weekday) => ({ technician_id: t.id, weekday, shift: t.shift }))),
  ));
} catch (error) {
  console.error(`Error: ${error.message}. Deshaciendo el alta de técnicos…`);
  const ids = [...techByN.values()].map((t) => t.id);
  await supabase.from("technician_shifts").delete().in("technician_id", ids);
  await supabase.from("technicians").delete().in("id", ids);
  await supabase.from("profiles").delete().in("id", createdUsers);
  for (const id of createdUsers) await supabase.auth.admin.deleteUser(id);
  process.exit(1);
}
console.log(`Técnicos: ${techByN.size} (cuentas, perfiles, fichas y turnos)`);

// A partir de aquí no se deshace (RN-06): si algo falla, se informa de lo hecho.
const done = [];
try {
  // -------------------------------------------------------------------------
  // 2. Excepciones de turno, clientes y servicios
  // -------------------------------------------------------------------------
  must("crear excepciones de turno", await supabase.from("shift_exceptions").insert(
    D.shiftExceptions.filter((e) => e.kind === "off").map(exceptionRow),
  ));
  must("crear turnos extra", await supabase.from("shift_exceptions").insert(
    D.shiftExceptions.filter((e) => e.kind === "extra").map(exceptionRow),
  ));
  done.push(`${D.shiftExceptions.length} excepciones`);

  const clientIds = new Map(D.clients.map((c) => [c.n, randomUUID()]));
  must("crear clientes", await supabase.from("clients").insert(
    D.clients.map(({ n, ...c }) => ({ id: clientIds.get(n), ...c })),
  ));
  done.push(`${D.clients.length} clientes`);

  const serviceById = new Map();
  const serviceCreated = plus(now, -60 * DAY);
  const serviceRows = D.services.map(({ n, ...s }) => {
    const row = { id: randomUUID(), ...s, created_at: serviceCreated.toISOString() };
    serviceById.set(n, row);
    return row;
  });
  must("crear servicios", await supabase.from("services").insert(serviceRows));
  must("registrar servicios", await supabase.from("activity_logs").insert([
    ...serviceRows.map((s) => log("create", "service", s.id,
      { name: s.name, unit_price_cents: s.unit_price_cents, vat_rate: s.vat_rate }, serviceCreated)),
    ...serviceRows.filter((s) => !s.is_active).map((s) => log("deactivate", "service", s.id,
      { name: s.name, is_active: false }, plus(now, -20 * DAY))),
  ]));
  done.push(`${serviceRows.length} servicios`);

  // -------------------------------------------------------------------------
  // 3. Órdenes: alta como pending/assigned (la 2 se asigna después, como en el seed)
  // -------------------------------------------------------------------------
  const techId = (n) => (n === null ? null : techByN.get(n).id);
  must("crear órdenes", await supabase.from("work_orders").insert(orders.map((o) => {
    const tech = o.n === 2 ? null : techId(o.tech);
    return {
      id: o.id,
      client_id: clientIds.get(o.client),
      technician_id: tech,
      title: o.title,
      description: o.description,
      priority: o.priority,
      type: o.type,
      status: tech ? "assigned" : "pending",
      scheduled_start: o.start?.toISOString() ?? null,
      scheduled_end: o.end?.toISOString() ?? null,
      created_by: owner.id,
      created_at: o.createdAt.toISOString(),
    };
  })));
  const codes = new Map(
    must("leer códigos", await supabase.from("work_orders").select("id, code").in("id", orders.map((o) => o.id)))
      .map((r) => [r.id, r.code]),
  );
  for (const o of orders) o.code = codes.get(o.id);
  must("registrar órdenes", await supabase.from("activity_logs").insert(
    orders.map((o) => log("create", "work_order", o.id, { code: o.code }, o.createdAt)),
  ));
  done.push(`${orders.length} órdenes`);

  const o2 = orderByN.get(2);
  must("asignar la orden 2", await supabase.from("work_orders")
    .update({ technician_id: techId(o2.tech), status: "assigned" }).eq("id", o2.id));

  // Líneas antes de cerrar las órdenes (ORDER_LINES_LOCKED).
  must("crear líneas de órdenes", await supabase.from("work_order_lines").insert(D.orderLines.map((l) => {
    const sv = serviceById.get(l.service);
    const wo = orderByN.get(l.order);
    return {
      work_order_id: wo.id, service_id: sv.id, description: sv.name, quantity: l.quantity,
      unit_price_cents: sv.unit_price_cents, vat_rate: sv.vat_rate, position: l.position,
      created_at: wo.createdAt.toISOString(),
    };
  })));
  done.push(`${D.orderLines.length} líneas de órdenes`);

  // Cancelaciones del admin.
  const cancelled = orders.filter((o) => o.status === "cancelled");
  must("cancelar órdenes", await supabase.from("work_orders")
    .update({ status: "cancelled" }).in("id", cancelled.map((o) => o.id)));
  must("registrar cancelaciones", await supabase.from("activity_logs").insert(
    cancelled.filter((o) => o.n > 5).map((o) => log("cancel", "work_order", o.id, { code: o.code }, now)),
  ));

  // Inicio y cierre por el técnico, con las horas del seed (el trigger las respeta solo a
  // service_role, migración 20261217300000).
  const started = orders.filter((o) => o.status === "in_progress" || o.status === "completed");
  for (const o of started) {
    must(`iniciar ${o.code}`, await supabase.from("work_orders")
      .update({ status: "in_progress", started_at: o.startedAt.toISOString() }).eq("id", o.id));
  }
  const completed = orders.filter((o) => o.status === "completed");
  for (const o of completed) {
    must(`completar ${o.code}`, await supabase.from("work_orders")
      .update({ status: "completed", completed_at: o.completedAt.toISOString(), resolution_notes: o.notes })
      .eq("id", o.id));
  }
  must("registrar actividad de técnicos", await supabase.from("activity_logs").insert([
    ...started.map((o) => ({
      ...log("status_change", "work_order", o.id, { code: o.code, from: "assigned", to: "in_progress" }, now),
      actor_id: techByN.get(o.tech).profileId,
    })),
    ...completed.map((o) => ({
      ...log("status_change", "work_order", o.id, { code: o.code, from: "in_progress", to: "completed" }, now),
      actor_id: techByN.get(o.tech).profileId,
    })),
  ]));
  done.push(`${cancelled.length} canceladas, ${started.length} iniciadas, ${completed.length} completadas`);

  // -------------------------------------------------------------------------
  // 4. Avisos (los crea el trigger al asignar): fecha y leídos como en el seed
  // -------------------------------------------------------------------------
  const orderById = new Map(orders.map((o) => [o.id, o]));
  const notes = must("leer avisos", await supabase.from("notifications")
    .select("id, work_order_id").in("work_order_id", orders.map((o) => o.id)));
  for (const n of notes) {
    const wo = orderById.get(n.work_order_id);
    const createdAt = min(plus(wo.createdAt, 10 * 60000), now);
    const read = ["in_progress", "completed", "cancelled"].includes(wo.status)
      || createdAt < plus(now, -7 * DAY);
    must("fechar avisos", await supabase.from("notifications").update({
      created_at: createdAt.toISOString(),
      read_at: read ? min(plus(createdAt, hours(2)), now).toISOString() : null,
    }).eq("id", n.id));
  }
  done.push(`${notes.length} avisos`);

  // -------------------------------------------------------------------------
  // 5. Presupuestos: nacen en borrador, reciben líneas y cambian de estado (#56)
  // -------------------------------------------------------------------------
  for (const q of quotes) {
    must("crear presupuesto", await supabase.from("quotes").insert({
      id: q.id, client_id: clientIds.get(q.client), notes: q.notes, created_by: owner.id,
      created_at: q.c.toISOString(),
    }));
  }
  const woLines = new Map();
  for (const l of D.orderLines) woLines.set(l.order, [...(woLines.get(l.order) ?? []), l]);
  const quoteLineRows = quotes.flatMap((q) => {
    const lines = q.orderN !== null
      ? woLines.get(q.orderN) ?? []
      : D.quoteLines.filter((l) => l.quote === q.n);
    return lines.map((l) => {
      const sv = serviceById.get(l.service);
      return {
        quote_id: q.id, service_id: sv.id, description: sv.name, quantity: l.quantity,
        unit_price_cents: sv.unit_price_cents, vat_rate: sv.vat_rate, position: l.position,
        created_at: q.c.toISOString(),
      };
    });
  });
  must("crear líneas de presupuestos", await supabase.from("quote_lines").insert(quoteLineRows));
  for (const q of quotes) {
    if (q.s) {
      must("enviar presupuesto", await supabase.from("quotes")
        .update({ status: "sent", sent_at: q.s.toISOString() }).eq("id", q.id));
    }
    if (q.status === "rejected") {
      must("rechazar presupuesto", await supabase.from("quotes")
        .update({ status: "rejected", decided_at: q.d.toISOString() }).eq("id", q.id));
    }
    if (q.status === "accepted") {
      must("aceptar presupuesto", await supabase.from("quotes")
        .update({ status: "accepted", decided_at: q.d.toISOString(), work_order_id: orderByN.get(q.orderN).id })
        .eq("id", q.id));
    }
  }
  const quoteCodes = new Map(
    must("leer presupuestos", await supabase.from("quotes").select("id, code").in("id", quotes.map((q) => q.id)))
      .map((r) => [r.id, r.code]),
  );
  must("registrar presupuestos", await supabase.from("activity_logs").insert(quotes.flatMap((q) => {
    const code = quoteCodes.get(q.id);
    const lines = quoteLineRows.filter((l) => l.quote_id === q.id).length;
    const rows = [log("create", "quote", q.id, { code, client_id: clientIds.get(q.client), lines }, q.c)];
    if (q.s) rows.push(log("send", "quote", q.id, { code }, q.s));
    if (q.status === "accepted") {
      const wo = orderByN.get(q.orderN);
      rows.push(log("accept", "quote", q.id, { code, work_order_id: wo.id, work_order_code: wo.code }, q.d));
    }
    if (q.status === "rejected") {
      rows.push(log("reject", "quote", q.id, { code, from_status: q.s ? "sent" : "draft" }, q.d));
    }
    return rows;
  })));
  done.push(`${quotes.length} presupuestos con ${quoteLineRows.length} líneas`);
} catch (error) {
  console.error(`Error: ${error.message}`);
  console.error(`Ya cargado (no se deshace, RN-06): técnicos, ${done.join(", ") || "nada más"}.`);
  process.exit(1);
}

console.log(`Cargado: ${done.join(" · ")}`);
console.log("Las contraseñas de los técnicos no se guardan: el admin puede asignarles una nueva.");
process.exit(0);

function exceptionRow(e) {
  return {
    technician_id: techByN.get(e.tech).id,
    date: addDays(thisMonday, e.dayOffset),
    kind: e.kind,
    shift: e.shift,
    reason: e.reason,
    created_by: owner.id,
  };
}

function log(action, entityType, entityId, details, at_) {
  return {
    actor_id: owner.id, action, entity_type: entityType, entity_id: entityId, details,
    created_at: at_.toISOString(),
  };
}
