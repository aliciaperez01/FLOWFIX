// @vitest-environment node
// Issue #35 · Registro de actividad (SPEC F-ACT-1; DATABASE activity_logs y §4 «Actividad del técnico» y
// «Clientes»; RN-04, RN-05). Server Actions, RPC y consultas reales sobre Supabase local; solo se
// sustituyen las piezas de Next. Datos propios con prefijo único; no se cuentan filas globales.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { anonClient, createClientRow, createOrder, SEED, serviceClient, signIn } from "./helpers";

const session: { client?: SupabaseClient } = {};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const { startWorkOrderAction, completeWorkOrderAction, cancelWorkOrderAction } = await import(
  "@/lib/work-orders/actions"
);
const { createClientAction, updateClientAction, setClientActiveAction } = await import("@/lib/clients/actions");
const { setTechnicianActiveAction } = await import("@/lib/technicians/actions");
const { listActivity, listActivityActors } = await import("@/lib/activity/queries");
const { parseActivityFilters } = await import("@/lib/activity/filters");

const TECH1_PROFILE = "00000000-0000-4000-a000-000000000002";
const idle = { status: "idle" as const, message: null };
const idleForm = { ...idle, fieldErrors: {}, values: {} };

let admin: SupabaseClient;
let tech1: SupabaseClient;
let clientId: string;

beforeAll(async () => {
  admin = await signIn("admin@flow.local");
  tech1 = await signIn("tecnico1@flow.local");
  clientId = await createClientRow(admin);
});

const uid = () => randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
const as = (client: SupabaseClient) => {
  session.client = client;
};
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};
const clientForm = (name: string, extra: Record<string, string> = {}) =>
  form({ name, tax_id: "", contact_name: "", email: "", phone: "", address: "", ...extra });

async function logs(entityId: string) {
  const { data, error } = await admin
    .from("activity_logs")
    .select("action, entity_type, actor_id, details")
    .eq("entity_id", entityId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return data;
}

/* Persona nueva (solo perfil) para aislar el filtro por actor de cualquier otra actividad. */
async function createActor(name: string) {
  const { data, error } = await serviceClient().auth.admin.createUser({
    email: `act-${randomUUID()}@flow.local`,
    password: `Aa1!${randomUUID()}`,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`crear usuario: ${error?.message}`);
  await admin.from("profiles").insert({ id: data.user.id, full_name: name, role: "technician" }).throwOnError();
  return data.user.id;
}

/* Registros con fecha controlada: solo se pueden fabricar con la clave de servicio (no hay INSERT por API). */
async function insertLogs(rows: Record<string, unknown>[]) {
  await serviceClient().from("activity_logs").insert(rows).throwOnError();
}

/* SQL dentro de una transacción que siempre se revierte (Supabase local, nunca producción). */
function psqlInRollback(sql: string): string {
  return execFileSync(
    "docker",
    ["exec", "-i", "supabase_db_flow", "psql", "-U", "postgres", "-d", "postgres", "-At", "-v", "ON_ERROR_STOP=0"],
    { input: `begin;\n${sql}\nrollback;\n`, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
  );
}

describe("Issue #35 · CA-1 actividad del técnico", () => {
  it("iniciar y completar dejan status_change con el técnico como autor; la cancelación del admin no se duplica; el técnico no inserta directamente", async () => {
    const id = await createOrder(admin, { title: `Act tec ${uid()}`, client_id: clientId, status: "assigned", technician_id: SEED.tech1 });
    as(tech1);
    expect((await startWorkOrderAction(idle, form({ id }))).status).toBe("success");
    expect((await completeWorkOrderAction({ ...idle, fieldError: null, notes: "" }, form({ id, resolution_notes: "Hecho" }))).status).toBe("success");

    const tecLogs = await logs(id);
    expect(tecLogs.map(({ action, entity_type, actor_id, details }) => ({ action, entity_type, actor_id, from: details?.from, to: details?.to }))).toEqual([
      { action: "status_change", entity_type: "work_order", actor_id: TECH1_PROFILE, from: "assigned", to: "in_progress" },
      { action: "status_change", entity_type: "work_order", actor_id: TECH1_PROFILE, from: "in_progress", to: "completed" },
    ]);

    // Admin: cancelar una orden en curso → solo `cancel` (el trigger no añade status_change).
    const other = await createOrder(admin, { title: `Act adm ${uid()}`, client_id: clientId, status: "assigned", technician_id: SEED.tech1 });
    as(tech1);
    expect((await startWorkOrderAction(idle, form({ id: other }))).status).toBe("success");
    as(admin);
    expect((await cancelWorkOrderAction(idle, form({ id: other }))).status).toBe("success");
    expect((await logs(other)).map((l) => [l.action, l.actor_id])).toEqual([
      ["status_change", TECH1_PROFILE],
      ["cancel", SEED.adminProfile],
    ]);

    // RN-05: sin inserción directa ni ejecución del trigger como función.
    const ins = await tech1.from("activity_logs").insert({ actor_id: TECH1_PROFILE, action: "create", entity_type: "client", entity_id: randomUUID() });
    expect(ins.error).not.toBeNull();
    const rpc = await tech1.rpc("log_technician_status_change");
    expect(rpc.error).not.toBeNull();
    expect((await logs(id))).toHaveLength(2);
  });
});

describe("Issue #35 · CA-2 reactivar registra activate", () => {
  it("cliente y técnico (el usuario se cubre en users.test.ts)", async () => {
    as(admin);
    const name = `Act cli ${uid()}`;
    expect((await createClientAction(idleForm, clientForm(name))).status).toBe("success");
    const { data: c } = await admin.from("clients").select("id").eq("name", name).single();
    expect(await setClientActiveAction(idle, form({ id: c!.id, active: "false" }))).toEqual({ status: "success", message: `Cliente «${name}» desactivado.` });
    expect(await setClientActiveAction(idle, form({ id: c!.id, active: "true" }))).toEqual({ status: "success", message: `Cliente «${name}» reactivado.` });
    expect((await logs(c!.id)).map((l) => [l.action, l.entity_type, l.actor_id])).toEqual([
      ["create", "client", SEED.adminProfile],
      ["deactivate", "client", SEED.adminProfile],
      ["activate", "client", SEED.adminProfile],
    ]);

    const actor = await createActor(`Act tecnico ${uid()}`);
    const { data: t } = await admin.from("technicians").insert({ profile_id: actor }).select("id").single();
    as(admin);
    expect((await setTechnicianActiveAction(idle, form({ id: t!.id, active: "false" }))).status).toBe("success");
    expect((await setTechnicianActiveAction(idle, form({ id: t!.id, active: "true" }))).status).toBe("success");
    expect((await logs(t!.id)).map((l) => l.action)).toEqual(["deactivate", "activate"]);
  });
});

describe("Issue #35 · CA-3 clientes por RPC", () => {
  it("atomicidad: si falla el registro en activity_logs no se guarda nada (crear, editar, desactivar)", async () => {
    const name = `Atom ${uid()}`;
    as(admin);
    expect((await createClientAction(idleForm, clientForm(name))).status).toBe("success");
    const { data: c } = await admin.from("clients").select("id").eq("name", name).single();
    const ghost = `Atom ghost ${uid()}`;

    // Se retira el permiso de inserción en activity_logs dentro de una transacción revertida: el
    // registro falla y cada RPC debe deshacer también su escritura en clients.
    const out = psqlInRollback(`
revoke insert on public.activity_logs from authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"${SEED.adminProfile}","role":"authenticated","aal":"aal2"}', true);
savepoint s1; select * from public.create_client('${ghost}', null, null, null, null, null); rollback to s1;
savepoint s2; select public.update_client('${c!.id}', 'Cambiado', null, null, null, null, null); rollback to s2;
savepoint s3; select public.set_client_active('${c!.id}', false); rollback to s3;
select 'RESULT', (select count(*) from public.clients where name = '${ghost}'),
       (select name || '|' || is_active from public.clients where id = '${c!.id}');`);
    expect(out).toContain(`RESULT|0|${name}|true`);

    // Y fuera de la transacción tampoco quedó nada.
    expect((await admin.from("clients").select("id").eq("name", ghost)).data).toEqual([]);
    expect((await logs(c!.id)).map((l) => l.action)).toEqual(["create"]);
  });

  it("mensajes al usuario y 42501 para el técnico en las tres RPC", async () => {
    const id = uid();
    as(admin);
    const ok = await createClientAction(idleForm, clientForm(`Msg ${id}`, { tax_id: `M${id}` }));
    expect(ok.message).toBe(`Cliente «Msg ${id}» creado.`);
    const { data: c } = await admin.from("clients").select("id").eq("name", `Msg ${id}`).single();

    const upd = await updateClientAction(idleForm, clientForm(`Msg2 ${id}`, { id: c!.id, tax_id: `M${id}` }));
    expect(upd.message).toBe(`Cliente «Msg2 ${id}» actualizado.`);
    const dup = await createClientAction(idleForm, clientForm(`Dup ${id}`, { tax_id: `M${id}` }));
    expect(dup.fieldErrors.tax_id).toMatch(/Ya existe un cliente con este CIF\/NIF/);
    const ghost = randomUUID();
    expect(await updateClientAction(idleForm, clientForm("X", { id: ghost }))).toMatchObject({ status: "error", message: "El cliente ya no existe." });
    expect(await setClientActiveAction(idle, form({ id: ghost, active: "false" }))).toEqual({ status: "error", message: "El cliente ya no existe." });
    expect(await logs(ghost)).toEqual([]);

    const calls = [
      tech1.rpc("create_client", { p_name: `Tec ${id}`, p_tax_id: null, p_contact_name: null, p_email: null, p_phone: null, p_address: null }),
      tech1.rpc("update_client", { p_id: c!.id, p_name: "Hack", p_tax_id: null, p_contact_name: null, p_email: null, p_phone: null, p_address: null }),
      tech1.rpc("set_client_active", { p_id: c!.id, p_active: false }),
    ];
    for (const res of await Promise.all(calls)) expect(res.error?.code).toBe("42501");
    // Anónimo: sin permiso de ejecución.
    const anon = await anonClient().rpc("set_client_active", { p_id: c!.id, p_active: false });
    expect(anon.error).not.toBeNull();
    const { data } = await admin.from("clients").select("name, is_active").eq("id", c!.id).single();
    expect(data).toEqual({ name: `Msg2 ${id}`, is_active: true });
    expect((await logs(c!.id)).map((l) => l.action)).toEqual(["create", "update"]);
  });
});

describe("Issue #35 · CA-4/CA-5 listActivity", () => {
  it("orden, 10 por página (#48), filtros (tipo, persona, fechas Madrid con `to` incluido), enlaces y página fuera de rango", async () => {
    const actorName = `Act actor ${uid()}`;
    const actor = await createActor(actorName);
    const base = Date.UTC(2031, 0, 20, 12); // invierno: Madrid = UTC+1
    const bulk = Array.from({ length: 52 }, (_, i) => ({
      actor_id: actor,
      action: "update",
      entity_type: "client",
      entity_id: randomUUID(),
      details: { name: `Bulk ${i}` },
      created_at: new Date(base + i * 60_000).toISOString(),
    }));
    // Bordes de día en Madrid: 10-mar 23:30 (22:30Z) y 11-mar 00:30 (23:30Z).
    const orderId = await createOrder(admin, { title: `Act link ${uid()}`, client_id: clientId, status: "assigned", technician_id: SEED.tech2 });
    const { data: order } = await admin.from("work_orders").select("code, title").eq("id", orderId).single();
    const edge = [
      { actor_id: actor, action: "update", entity_type: "work_order", entity_id: orderId, details: { title: "x" }, created_at: "2031-03-10T22:30:00Z" },
      { actor_id: actor, action: "create", entity_type: "profile", entity_id: randomUUID(), details: { full_name: "Perfil borde", role: "technician" }, created_at: "2031-03-10T23:30:00Z" },
    ];
    await insertLogs([...bulk, ...edge]);
    as(admin);
    const list = (params: Record<string, string>) => listActivity(parseActivityFilters({ actor, ...params }));

    const p1 = await list({});
    expect(p1.total).toBe(54);
    expect(p1.pageCount).toBe(6);
    expect(p1.rows).toHaveLength(10);
    const times = p1.rows.map((r) => Date.parse(r.created_at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect(p1.rows[0]).toMatchObject({ action: "create", entity_type: "profile", actor_name: actorName, entity_label: "Perfil borde", summary: "Rol: Técnico" });
    expect(p1.rows[1]).toMatchObject({ entity_href: `/work-orders/${orderId}`, entity_label: `${order!.code} · ${order!.title}`, summary: "Cambios: título" });
    expect(p1.rows.filter((r) => r.entity_type === "client").every((r) => r.entity_href === null)).toBe(true);

    const p2 = await list({ page: "2" });
    expect(p2.rows.map((r) => r.entity_label)).toEqual(Array.from({ length: 10 }, (_, i) => `Bulk ${43 - i}`));
    const last = await list({ page: "6" });
    expect(last.rows.map((r) => r.entity_label)).toEqual(["Bulk 3", "Bulk 2", "Bulk 1", "Bulk 0"]);
    // Issue #37 · criterio 6: fuera de rango → última página válida con el total real; sin resultados → página 1.
    const out = await list({ page: "999" });
    expect(out).toMatchObject({ page: 6, pageCount: 6, total: 54 });
    expect(out.rows.map((r) => r.entity_label)).toEqual(["Bulk 3", "Bulk 2", "Bulk 1", "Bulk 0"]);
    expect(await list({ type: "technician", page: "999" })).toMatchObject({ rows: [], page: 1, pageCount: 1, total: 0 });

    expect((await list({ type: "profile" })).rows.map((r) => r.entity_label)).toEqual(["Perfil borde"]);
    expect((await list({ type: "technician" })).rows).toEqual([]);
    expect((await list({ from: "2031-03-10", to: "2031-03-10" })).rows.map((r) => r.entity_type)).toEqual(["work_order"]);
    expect((await list({ from: "2031-03-11", to: "2031-03-11" })).rows.map((r) => r.entity_type)).toEqual(["profile"]);
    expect((await list({ to: "2031-01-20" })).total).toBe(52);
    expect((await list({ from: "2031-01-21", to: "2031-03-09" })).rows).toEqual([]);

    expect((await listActivityActors()).find((a) => a.id === actor)).toEqual({ id: actor, name: actorName, is_active: true });
  });

  it("CA-5: no expone emails, ids ni secretos de details; solo el resumen", async () => {
    const actor = await createActor(`Act priv ${uid()}`);
    const entity = randomUUID();
    const techRef = randomUUID();
    const secret = `sk_${uid()}`;
    await insertLogs([
      { actor_id: actor, action: "create", entity_type: "client", entity_id: entity, details: { name: "Cliente privado", email: "privado@cliente.test", token: secret, password: secret } },
      { actor_id: actor, action: "assign", entity_type: "work_order", entity_id: randomUUID(), details: { code: "OT-PRIV", to_technician_id: techRef, note: secret } },
    ]);
    as(admin);
    const { rows } = await listActivity(parseActivityFilters({ actor }));
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row).not.toHaveProperty("details");
    const shown = rows.map((r) => [r.actor_name, r.entity_label, r.summary].join(" ")).join(" ");
    expect(shown).not.toMatch(/privado@cliente\.test|@flow\.local/);
    expect(shown).not.toContain(secret);
    expect(shown).not.toContain(techRef);
    expect(shown).not.toContain(entity);
    expect(rows.find((r) => r.entity_type === "work_order")?.summary).toBe("Asignada a técnico sin nombre");
    expect(JSON.stringify(rows)).not.toContain(secret);
  });

  it("RN-05: el técnico y el anónimo son redirigidos y la RLS no les deja leer activity_logs", async () => {
    as(tech1);
    await expect(listActivity(parseActivityFilters({}))).rejects.toThrow("REDIRECT:/my-orders");
    await expect(listActivityActors()).rejects.toThrow("REDIRECT:/my-orders");
    as(anonClient());
    await expect(listActivity(parseActivityFilters({}))).rejects.toThrow("REDIRECT:/login");
    expect((await tech1.from("activity_logs").select("id").limit(1)).data ?? []).toEqual([]);
  });
});
