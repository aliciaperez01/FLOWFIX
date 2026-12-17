#!/usr/bin/env node
/*
 * Usuarios de demo del profesorado (Issue #102; RN-14; DEPLOY §3). Solo toca perfiles con
 * is_demo = true; nunca la cuenta principal ni usuarios reales.
 *
 *   create  Da de alta un admin de demo y un técnico de demo (ficha, turno de mañana de lunes a
 *           viernes y 3 órdenes asignadas). Muestra sus contraseñas UNA sola vez.
 *   remove  Retira los usuarios de demo: revoca sus sesiones y los bloquea en Auth. Si no dejaron
 *           rastro (ninguna fila los referencia) los borra; si lo dejaron (FK on delete restrict,
 *           RN-06) los bloquea y anonimiza: «Usuario de demo retirado», email y contraseña
 *           inutilizados.
 *
 * Sin --apply solo simula. Variables: NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY
 * (del entorno; no imprime la clave).
 * Uso: node scripts/demo-users.mjs create|remove [--apply]
 */
import { randomUUID } from "node:crypto";
import {
  EMAIL_DOMAIN, at, connect, count, fail, findOwner, must, plus, randomPassword, wd,
} from "./demo-shared.mjs";

const RETIRED_NAME = "Usuario de demo retirado";
const BAN_FOREVER = "876000h";
const DEMO = {
  admin: { email: `demo-admin@${EMAIL_DOMAIN}`, fullName: "Admin de demo", role: "admin" },
  technician: { email: `demo-tecnico@${EMAIL_DOMAIN}`, fullName: "Técnico de demo", role: "technician" },
};
const DEMO_TECH = { phone: "600000099", specialty: "Mantenimiento general", shift: "morning", weekdays: [1, 2, 3, 4, 5] };
/* Órdenes del técnico de demo: día laborable relativo, franja (turno de mañana) y datos. */
const DEMO_ORDERS = [
  { off: 0, from: "12:00", to: "14:00", title: "Revisión de caldera de comunidad", priority: "medium", type: "hvac" },
  { off: 1, from: "09:00", to: "11:00", title: "Sustitución de enchufes en oficina", priority: "low", type: "electrical" },
  { off: 3, from: "10:00", to: "13:00", title: "Mantenimiento preventivo de splits", priority: "high", type: "hvac" },
];

const [command] = process.argv.slice(2);
const apply = process.argv.includes("--apply");
if (command !== "create" && command !== "remove") {
  console.error("Uso: node scripts/demo-users.mjs create|remove [--apply]");
  process.exit(1);
}

const { host, supabase, newAuthClient } = connect();
const owner = await findOwner(supabase);
console.log(`Destino: ${host}`);

const demos = must("leer usuarios de demo", await supabase
  .from("profiles").select("id, full_name, role, is_active").eq("is_demo", true).eq("is_owner", false));

if (command === "create") await create();
else await remove();
process.exit(0);

// ---------------------------------------------------------------------------
async function create() {
  const active = demos.filter((d) => d.is_active);
  if (active.length > 0) {
    console.error(`Ya hay ${active.length} usuario(s) de demo activo(s). Retíralos antes con: node scripts/demo-users.mjs remove --apply`);
    process.exit(1);
  }
  const clients = must("leer clientes", await supabase
    .from("clients").select("id, name").eq("is_active", true).order("name").limit(DEMO_ORDERS.length));
  const orders = DEMO_ORDERS.slice(0, clients.length).map((o, i) => ({
    ...o, id: randomUUID(), client: clients[i],
    start: at(wd(o.off), o.from), end: at(wd(o.off), o.to),
  }));

  console.log("Se crearían (is_demo = true, sin MFA):");
  console.log(`  ${DEMO.admin.fullName} · ${DEMO.admin.email} · admin`);
  console.log(`  ${DEMO.technician.fullName} · ${DEMO.technician.email} · técnico, turno de mañana L–V`);
  console.log(`  ${orders.length} órdenes asignadas al técnico de demo (autor: ${owner.full_name})`);
  if (orders.length < DEMO_ORDERS.length) console.log("  Aviso: faltan clientes activos; carga antes los datos (load-demo-data.mjs).");
  if (!apply) {
    console.log("Simulación: no se ha cambiado nada. Para crearlos: node scripts/demo-users.mjs create --apply");
    return;
  }

  const created = [];
  const credentials = [];
  let techId = null;
  try {
    for (const user of [DEMO.admin, DEMO.technician]) {
      const password = randomPassword();
      const { data, error } = await supabase.auth.admin.createUser({
        email: user.email, password, email_confirm: true, user_metadata: { full_name: user.fullName },
      });
      if (error) throw new Error(`crear la cuenta ${user.email}: ${error.message}`);
      created.push(data.user.id);
      user.id = data.user.id;
      credentials.push({ ...user, password });
    }
    must("crear perfiles", await supabase.from("profiles").insert(
      [DEMO.admin, DEMO.technician].map((u) => ({ id: u.id, full_name: u.fullName, role: u.role, is_demo: true })),
    ));
    techId = randomUUID();
    must("crear la ficha de técnico", await supabase.from("technicians").insert({
      id: techId, profile_id: DEMO.technician.id, phone: DEMO_TECH.phone, specialty: DEMO_TECH.specialty,
    }));
    must("crear el turno", await supabase.from("technician_shifts").insert(
      DEMO_TECH.weekdays.map((weekday) => ({ technician_id: techId, weekday, shift: DEMO_TECH.shift })),
    ));
  } catch (error) {
    console.error(`Error: ${error.message}. Deshaciendo…`);
    if (techId) {
      await supabase.from("technician_shifts").delete().eq("technician_id", techId);
      await supabase.from("technicians").delete().eq("id", techId);
    }
    if (created.length) await supabase.from("profiles").delete().in("id", created).eq("is_demo", true);
    for (const id of created) await supabase.auth.admin.deleteUser(id);
    process.exit(1);
  }

  const now = new Date();
  const logs = [DEMO.admin, DEMO.technician].map((u) => ({
    actor_id: owner.id, action: "create", entity_type: "profile", entity_id: u.id,
    details: { full_name: u.fullName, role: u.role }, created_at: now.toISOString(),
  }));
  if (orders.length) {
    const rows = must("crear órdenes", await supabase.from("work_orders").insert(orders.map((o) => ({
      id: o.id, client_id: o.client.id, technician_id: techId, title: o.title, priority: o.priority,
      type: o.type, status: "assigned", scheduled_start: o.start.toISOString(),
      scheduled_end: o.end.toISOString(), created_by: owner.id,
    }))).select("id, code"));
    for (const r of rows) {
      logs.push({
        actor_id: owner.id, action: "create", entity_type: "work_order", entity_id: r.id,
        details: { code: r.code }, created_at: plus(now, 1000).toISOString(),
      });
    }
  }
  const { error: logError } = await supabase.from("activity_logs").insert(logs);
  if (logError) console.error(`Aviso: no se pudo registrar la actividad (${logError.message}).`);

  console.log(`Creados: 2 usuarios de demo, turno L–V y ${orders.length} órdenes asignadas.`);
  console.log("Credenciales (se muestran UNA sola vez; guárdalas en el gestor de contraseñas):");
  for (const c of credentials) console.log(`  ${c.role === "admin" ? "Admin  " : "Técnico"}  ${c.email}  ${c.password}`);
}

// ---------------------------------------------------------------------------
async function remove() {
  const pending = demos.filter((d) => !(d.full_name === RETIRED_NAME && !d.is_active));
  if (demos.length > pending.length) console.log(`Ya retirados (se omiten): ${demos.length - pending.length}`);
  if (pending.length === 0) {
    console.log("No hay usuarios de demo que retirar.");
    return;
  }

  const plan = [];
  for (const d of pending) {
    const tech = must("leer ficha", await supabase.from("technicians").select("id").eq("profile_id", d.id).maybeSingle());
    const refs = await references(d.id, tech?.id ?? null);
    plan.push({ ...d, techId: tech?.id ?? null, refs });
    console.log(`  ${d.full_name} (${d.role}): ${refs === 0 ? "sin rastro → se borra" : `${refs} referencias → se bloquea y anonimiza`}`);
  }
  if (!apply) {
    console.log("Simulación: no se ha cambiado nada. Para retirarlos: node scripts/demo-users.mjs remove --apply");
    return;
  }

  for (const d of plan) {
    const { data: authUser, error: getError } = await supabase.auth.admin.getUserById(d.id);
    if (getError) fail(`leer la cuenta de ${d.full_name}`, getError);

    // 1. Revocar sesiones: contraseña nueva que nadie conoce, inicio de sesión y cierre global.
    const tempPassword = randomPassword();
    must("cambiar la contraseña", await supabase.auth.admin.updateUserById(d.id, { password: tempPassword }));
    const client = newAuthClient();
    const { error: signInError } = await client.auth.signInWithPassword({ email: authUser.user.email, password: tempPassword });
    const { error: signOutError } = signInError ? { error: signInError } : await client.auth.signOut({ scope: "global" });
    const sessions = signOutError ? `sesiones no revocadas (${signOutError.message}); el bloqueo impide renovarlas` : "sesiones revocadas";

    // 2. Bloqueo en Auth.
    must("bloquear en Auth", await supabase.auth.admin.updateUserById(d.id, { ban_duration: BAN_FOREVER }));

    const log = {
      actor_id: owner.id, action: "deactivate", entity_type: "profile", entity_id: d.id,
      details: { full_name: RETIRED_NAME },
    };
    if (d.refs === 0) {
      // 3a. Sin rastro: se borra (ficha, turnos, perfil y cuenta).
      if (d.techId) {
        must("borrar turnos", await supabase.from("technician_shifts").delete().eq("technician_id", d.techId));
        must("borrar ficha", await supabase.from("technicians").delete().eq("id", d.techId));
      }
      must("borrar perfil", await supabase.from("profiles").delete().eq("id", d.id).eq("is_demo", true));
      must("borrar cuenta", await supabase.auth.admin.deleteUser(d.id));
      must("registrar la baja", await supabase.from("activity_logs").insert(log));
      console.log(`${d.full_name}: ${sessions}; borrado.`);
    } else {
      // 3b. Con rastro: baja lógica y anonimización (RN-06).
      must("bloquear perfil", await supabase.from("profiles")
        .update({ is_active: false, full_name: RETIRED_NAME }).eq("id", d.id).eq("is_demo", true));
      if (d.techId) {
        must("desactivar ficha", await supabase.from("technicians")
          .update({ is_active: false, phone: null }).eq("id", d.techId));
      }
      must("anonimizar la cuenta", await supabase.auth.admin.updateUserById(d.id, {
        email: `retirado-${d.id}@${EMAIL_DOMAIN}`,
        password: randomPassword(),
        user_metadata: { full_name: RETIRED_NAME },
        ban_duration: BAN_FOREVER,
      }));
      must("registrar la baja", await supabase.from("activity_logs").insert(log));
      console.log(`${d.full_name}: ${sessions}; bloqueado y anonimizado (${d.refs} referencias).`);
    }
  }
}

/* Filas que referencian al perfil o a su ficha (FK on delete restrict). Sin contar sus turnos. */
async function references(profileId, techId) {
  const checks = [
    ["activity_logs", "actor_id", profileId],
    ["notifications", "recipient_id", profileId],
    ["quotes", "created_by", profileId],
    ["shift_exceptions", "created_by", profileId],
    ["work_order_history", "changed_by", profileId],
    ["work_orders", "created_by", profileId],
  ];
  if (techId) {
    checks.push(
      ["shift_exceptions", "technician_id", techId],
      ["work_order_history", "from_technician_id", techId],
      ["work_order_history", "to_technician_id", techId],
      ["work_order_photos", "technician_id", techId],
      ["work_orders", "technician_id", techId],
    );
  }
  let total = 0;
  for (const [table, column, value] of checks) total += await count(supabase, table, (q) => q.eq(column, value));
  return total;
}
