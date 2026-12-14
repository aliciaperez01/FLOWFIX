// @vitest-environment node
// Issue #21 · Órdenes de trabajo del admin (SPEC F-OT-1..3, §4, RN-01, RN-03..06; DATABASE §4).
// Server Actions, consulta y RPC reales sobre Supabase local; solo se sustituyen las piezas de Next.
// Las órdenes que se modifican se crean aquí con títulos únicos; las del seed solo se leen.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it, vi } from "vitest";

import {
  anonClient,
  createClientRow,
  createInactiveTechnician,
  createInProgressOrder,
  isoAhead,
  SEED,
  serviceClient,
  shiftSlot,
  signIn,
} from "./helpers";

const session: { client?: SupabaseClient } = {};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const { createWorkOrderAction, updateWorkOrderAction, assignWorkOrderAction, cancelWorkOrderAction } =
  await import("@/lib/work-orders/actions");
const { listWorkOrders } = await import("@/lib/work-orders/queries");
const { WORK_ORDER_ERRORS } = await import("@/lib/work-orders/errors");
const { parseWorkOrderFilters } = await import("@/lib/validation/work-orders");

const idleForm = { status: "idle" as const, message: null, fieldErrors: {}, values: {} };
const idle = { status: "idle" as const, message: null };

let admin: SupabaseClient;
let tech: SupabaseClient;
let clientId: string;

beforeAll(async () => {
  admin = await signIn("admin@flow.local");
  tech = await signIn("tecnico1@flow.local");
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
/* RN-09 (#64): con técnico y sin franja indicada, una hora dentro del turno de mañana. */
const slotFor = (extra: Record<string, string>) => {
  if (!extra.technician_id || "scheduled_start" in extra) return {};
  const s = shiftSlot();
  return { scheduled_start: s.localStart, scheduled_end: s.localEnd };
};
/*
 * Técnico dado de baja que conserva su semana tipo (lun–vie de mañana): así la franja cabe en su
 * turno y lo que se comprueba es RN-01 (inactivo), no RN-09 (#64).
 */
async function inactiveTechnicianWithShifts(): Promise<string> {
  const id = await createInactiveTechnician(admin);
  const rows = [1, 2, 3, 4, 5].map((weekday) => ({ technician_id: id, weekday, shift: "morning" }));
  await serviceClient().from("technician_shifts").insert(rows).throwOnError();
  return id;
}
const createForm = (title: string, extra: Record<string, string> = {}) =>
  form({
    client_id: clientId,
    title,
    description: "",
    priority: "medium",
    type: "plumbing",
    scheduled_start: "",
    scheduled_end: "",
    technician_id: "",
    ...slotFor(extra),
    ...extra,
  });

async function byTitle(title: string) {
  const { data } = await admin
    .from("work_orders")
    .select("id, code, status, technician_id, title, description, priority, scheduled_start, scheduled_end, created_by")
    .eq("title", title);
  return data ?? [];
}

async function createViaAction(title: string, extra: Record<string, string> = {}) {
  as(admin);
  const res = await createWorkOrderAction(idleForm, createForm(title, extra));
  expect(res.status, res.message ?? "").toBe("success");
  const [row] = await byTitle(title);
  return row;
}

async function history(id: string) {
  const { data } = await admin
    .from("work_order_history")
    .select("from_status, to_status, from_technician_id, to_technician_id, changed_by")
    .eq("work_order_id", id)
    .order("created_at", { ascending: true });
  return data ?? [];
}

async function logs(id: string) {
  const { data } = await admin
    .from("activity_logs")
    .select("action, entity_type, actor_id")
    .eq("entity_id", id)
    .order("created_at", { ascending: true });
  return data ?? [];
}

describe("Issue #21 · órdenes de trabajo (admin)", () => {
  it("F-OT-3: lista de la BD, urgentes primero, filtros por estado/prioridad/técnico/cliente/fechas y búsqueda", async () => {
    const id = uid();
    const otherClient = await createClientRow(admin);
    as(admin);
    const a = await createViaAction(`Lista A ${id}`, {
      priority: "low",
      scheduled_start: "2030-03-10T08:00:00.000Z",
      scheduled_end: "2030-03-10T10:00:00.000Z",
    });
    const u = await createViaAction(`Lista U ${id}`, {
      priority: "urgent",
      technician_id: SEED.tech1,
      client_id: otherClient,
      scheduled_start: "2030-03-12T08:00:00.000Z",
    });
    const f = (p: Record<string, string>) => listWorkOrders(parseWorkOrderFilters({ q: id, ...p }));
    const ids = async (p: Record<string, string> = {}) => (await f(p)).map((r) => r.id);

    // Búsqueda por título (case-insensitive) y orden: urgente primero aunque su fecha sea posterior.
    expect(await ids()).toEqual([u.id, a.id]);
    expect(await ids({ q: `lista a ${id.toLowerCase()}` })).toEqual([a.id]);
    // Búsqueda por código.
    expect((await listWorkOrders(parseWorkOrderFilters({ q: a.code }))).map((r) => r.id)).toEqual([a.id]);
    // Datos unidos para la tabla.
    const [row] = await f({ priority: "urgent" });
    expect(row).toMatchObject({ id: u.id, status: "assigned", technician_name: "Tomás Técnico" });

    expect(await ids({ status: "pending" })).toEqual([a.id]);
    expect(await ids({ priority: "low" })).toEqual([a.id]);
    expect(await ids({ technician: SEED.tech1 })).toEqual([u.id]);
    expect(await ids({ technician: "none" })).toEqual([a.id]);
    expect(await ids({ client: otherClient })).toEqual([u.id]);
    // Rango de fechas (día en Europe/Madrid, `to` incluido).
    expect(await ids({ from: "2030-03-11", to: "2030-03-12" })).toEqual([u.id]);
    expect(await ids({ from: "2030-03-10", to: "2030-03-10" })).toEqual([a.id]);
    // Filtros basura no rompen la consulta.
    for (const q of [`${id}),title.ilike.*`, ",", '"', "%"]) {
      await expect(listWorkOrders(parseWorkOrderFilters({ q })), q).resolves.toBeInstanceOf(Array);
    }
    expect(await ids({ status: "nope", priority: "x", technician: "x", client: "x", from: "x" })).toEqual([u.id, a.id]);
  });

  it("F-OT-1 / RN-01: crear sin técnico → pending, con técnico → assigned; cliente o técnico inactivo → mensaje legible y nada escrito", async () => {
    const id = uid();
    const p = await createViaAction(`Alta P ${id}`);
    expect(p).toMatchObject({ status: "pending", technician_id: null, created_by: SEED.adminProfile });
    expect(p.code).toBeTruthy();
    const s = await createViaAction(`Alta S ${id}`, { technician_id: SEED.tech1, description: " desc " });
    expect(s).toMatchObject({ status: "assigned", technician_id: SEED.tech1, description: "desc" });
    expect(await history(s.id)).toEqual([
      { from_status: null, to_status: "assigned", from_technician_id: null, to_technician_id: SEED.tech1, changed_by: SEED.adminProfile },
    ]);
    expect(await logs(s.id)).toEqual([{ action: "create", entity_type: "work_order", actor_id: SEED.adminProfile }]);

    const inactiveClient = await createClientRow(admin, false);
    const inactiveTech = await inactiveTechnicianWithShifts();
    as(admin);
    const badClient = await createWorkOrderAction(idleForm, createForm(`Alta X ${id}`, { client_id: inactiveClient }));
    expect(badClient).toMatchObject({ status: "error", message: WORK_ORDER_ERRORS.inactiveClient });
    expect(badClient.values.title).toBe(`Alta X ${id}`);
    const badTech = await createWorkOrderAction(idleForm, createForm(`Alta X ${id}`, { technician_id: inactiveTech }));
    expect(badTech).toMatchObject({ status: "error", message: WORK_ORDER_ERRORS.inactiveTechnician });
    // Inexistentes también.
    const ghost = await createWorkOrderAction(idleForm, createForm(`Alta X ${id}`, { technician_id: randomUUID() }));
    expect(ghost.status).toBe("error");
    expect(ghost.message).not.toMatch(/RN-|SQL|violat/i);
    // Validación en servidor: sin título ni cliente.
    const empty = await createWorkOrderAction(idleForm, createForm("  ", { client_id: "" }));
    expect(Object.keys(empty.fieldErrors).sort()).toEqual(["client_id", "title"]);
    expect(await byTitle(`Alta X ${id}`)).toEqual([]);
  });

  it("§4: editar una orden no final persiste y registra; completed/cancelled no se editan", async () => {
    const id = uid();
    const o = await createViaAction(`Edita ${id}`);
    as(admin);
    const fields = {
      id: o.id,
      title: `Editada ${id}`,
      description: "Nueva",
      priority: "high",
      type: "hvac",
      scheduled_start: "2030-05-01T08:00:00.000Z",
      scheduled_end: "2030-05-01T09:30:00.000Z",
    };
    const ok = await updateWorkOrderAction(idleForm, form(fields));
    expect(ok.status, ok.message ?? "").toBe("success");
    const [row] = await byTitle(`Editada ${id}`);
    expect(row).toMatchObject({ id: o.id, description: "Nueva", priority: "high", status: "pending" });
    expect(new Date(row.scheduled_end).toISOString()).toBe("2030-05-01T09:30:00.000Z");
    expect((await logs(o.id)).map((l) => l.action)).toEqual(["create", "update"]);

    // Orden en curso (no final): también editable.
    const inProg = await createInProgressOrder(admin, tech);
    as(admin);
    expect((await updateWorkOrderAction(idleForm, form({ ...fields, id: inProg, title: `EnCurso ${id}` }))).status).toBe("success");

    // completed (seed, solo se intenta) y cancelada: rechazadas sin cambios.
    const c = await createViaAction(`Cancelada ${id}`);
    await cancelWorkOrderAction(idle, form({ id: c.id }));
    for (const target of [SEED.tech2CompletedOrder, c.id]) {
      const { data: before } = await admin.from("work_orders").select("title, updated_at").eq("id", target).single();
      const res = await updateWorkOrderAction(idleForm, form({ ...fields, id: target, title: `Hack ${id}` }));
      expect(res).toMatchObject({ status: "error", message: WORK_ORDER_ERRORS.final });
      const { data: after } = await admin.from("work_orders").select("title, updated_at").eq("id", target).single();
      expect(after).toEqual(before);
    }
  });

  it("F-OT-2 / §4 / RN-04: asignar, reasignar y desasignar dejan historial y log; transiciones inválidas y sin cambio se rechazan", async () => {
    const slot = shiftSlot(); // RN-09 (#64): franja en turno para poder asignar
    const o = await createViaAction(`Asigna ${uid()}`, { scheduled_start: slot.localStart, scheduled_end: slot.localEnd });
    as(admin);
    const assign = (technician_id: string, target = o.id) => assignWorkOrderAction(idle, form({ id: target, technician_id }));

    expect((await assign(SEED.tech1)).status).toBe("success");
    expect((await assign(SEED.tech2)).status).toBe("success");
    expect((await assign("")).status).toBe("success");
    const [row] = await byTitle((await admin.from("work_orders").select("title").eq("id", o.id).single()).data!.title);
    expect(row).toMatchObject({ status: "pending", technician_id: null });

    expect(await history(o.id)).toEqual([
      expect.objectContaining({ from_status: null, to_status: "pending" }),
      { from_status: "pending", to_status: "assigned", from_technician_id: null, to_technician_id: SEED.tech1, changed_by: SEED.adminProfile },
      { from_status: "assigned", to_status: "assigned", from_technician_id: SEED.tech1, to_technician_id: SEED.tech2, changed_by: SEED.adminProfile },
      { from_status: "assigned", to_status: "pending", from_technician_id: SEED.tech2, to_technician_id: null, changed_by: SEED.adminProfile },
    ]);
    expect((await logs(o.id)).map((l) => l.action)).toEqual(["create", "assign", "assign", "assign"]);

    // Sin cambio (ASSIGN_NOOP), técnico inactivo, orden en curso o final: error legible y nada escrito.
    const inactiveTech = await inactiveTechnicianWithShifts();
    const inProg = await createInProgressOrder(admin, tech);
    as(admin);
    const hBefore = (await history(o.id)).length;
    expect(await assign("")).toEqual({ status: "error", message: WORK_ORDER_ERRORS.noop });
    expect(await assign(inactiveTech)).toEqual({ status: "error", message: WORK_ORDER_ERRORS.inactiveTechnician });
    expect(await assign(SEED.tech2, inProg)).toEqual({ status: "error", message: WORK_ORDER_ERRORS.transition });
    expect(await assign(SEED.tech1, SEED.tech2CompletedOrder)).toEqual({ status: "error", message: WORK_ORDER_ERRORS.final });
    expect(await history(o.id)).toHaveLength(hBefore);
    expect(await logs(o.id)).toHaveLength(4);
    // Las asignaciones rechazadas no escriben nada; solo queda el inicio del técnico (F-ACT-1, Issue #35).
    expect(await logs(inProg)).toEqual([
      { action: "status_change", entity_type: "work_order", actor_id: "00000000-0000-4000-a000-000000000002" },
    ]);
  });

  it("RN-06 / RN-04: cancelar deja la orden cancelled, con historial y log; no se borra; finales no se cancelan", async () => {
    const o = await createViaAction(`Cancela ${uid()}`, { technician_id: SEED.tech1 });
    as(admin);
    const res = await cancelWorkOrderAction(idle, form({ id: o.id }));
    expect(res).toEqual({ status: "success", message: `Orden ${o.code} cancelada.` });
    const { data } = await admin.from("work_orders").select("status").eq("id", o.id).single();
    expect(data?.status).toBe("cancelled");
    expect((await history(o.id)).at(-1)).toMatchObject({ from_status: "assigned", to_status: "cancelled", changed_by: SEED.adminProfile });
    expect((await logs(o.id)).map((l) => l.action)).toEqual(["create", "cancel"]);

    // En curso también se cancela.
    const inProg = await createInProgressOrder(admin, tech);
    as(admin);
    expect((await cancelWorkOrderAction(idle, form({ id: inProg }))).status).toBe("success");

    // Cancelada o completada: rechazo legible.
    expect(await cancelWorkOrderAction(idle, form({ id: o.id }))).toEqual({ status: "error", message: WORK_ORDER_ERRORS.final });
    expect(await cancelWorkOrderAction(idle, form({ id: SEED.tech2CompletedOrder }))).toEqual({ status: "error", message: WORK_ORDER_ERRORS.final });
    expect(await cancelWorkOrderAction(idle, form({ id: randomUUID() }))).toEqual({ status: "error", message: WORK_ORDER_ERRORS.notFound });

    // Sin borrado físico (RN-06): DELETE por API no elimina orden, historial ni logs.
    const del = await admin.from("work_orders").delete().eq("id", o.id).select("id");
    expect(del.data ?? []).toEqual([]);
    await admin.from("work_order_history").delete().eq("work_order_id", o.id);
    await admin.from("activity_logs").delete().eq("entity_id", o.id);
    expect((await byTitle((await admin.from("work_orders").select("title").eq("id", o.id).single()).data!.title))).toHaveLength(1);
    expect((await history(o.id)).length).toBeGreaterThanOrEqual(2);
    expect(await logs(o.id)).toHaveLength(2);
  });

  it("RN-03: fechas incoherentes → error legible en la acción (crear y editar) y rechazo en la RPC sin escribir", async () => {
    const id = uid();
    as(admin);
    const bad = { scheduled_start: "2030-06-01T10:00:00.000Z", scheduled_end: "2030-06-01T10:00:00.000Z" };
    const c = await createWorkOrderAction(idleForm, createForm(`Fechas ${id}`, bad));
    expect(c.status).toBe("error");
    expect(c.fieldErrors.scheduled_end).toBe(WORK_ORDER_ERRORS.schedule);

    const o = await createViaAction(`FechasOk ${id}`);
    as(admin);
    const u = await updateWorkOrderAction(idleForm, form({ id: o.id, title: `FechasOk ${id}`, description: "", priority: "low", type: "other", ...bad }));
    expect(u.fieldErrors.scheduled_end).toBe(WORK_ORDER_ERRORS.schedule);

    // Segunda barrera: la RPC (CHECK) rechaza y el mensaje traducido es legible.
    const { error } = await admin.rpc("create_work_order", {
      p_client_id: clientId,
      p_title: `Fechas ${id}`,
      p_description: null,
      p_priority: "low",
      p_type: "other",
      p_scheduled_start: isoAhead(120),
      p_scheduled_end: isoAhead(60),
      p_technician_id: null,
    });
    expect(error?.code).toBe("23514");
    const { workOrderErrorMessage } = await import("@/lib/work-orders/errors");
    expect(workOrderErrorMessage(error, "x")).toBe(WORK_ORDER_ERRORS.schedule);
    expect(await byTitle(`Fechas ${id}`)).toEqual([]);
    expect((await logs(o.id)).map((l) => l.action)).toEqual(["create"]);
  });

  it("atomicidad: una RPC que falla no deja orden, historial ni log; una que funciona deja exactamente uno de cada", async () => {
    const id = uid();
    const inactiveTech = await inactiveTechnicianWithShifts();
    // create: falla en el trigger (RN-01) → ni orden ni log.
    const { error } = await admin.rpc("create_work_order", {
      p_client_id: clientId,
      p_title: `Atom ${id}`,
      p_description: null,
      p_priority: "medium",
      p_type: "other",
      p_scheduled_start: null,
      p_scheduled_end: null,
      p_technician_id: inactiveTech,
    });
    expect(error?.code).toBe("23514");
    expect(await byTitle(`Atom ${id}`)).toEqual([]);
    const { count } = await admin
      .from("activity_logs")
      .select("id", { count: "exact", head: true })
      .eq("action", "create")
      .eq("details->>title", `Atom ${id}`);
    expect(count).toBe(0);

    // update: priority null viola NOT NULL tras bloquear la fila → nada cambia ni se registra.
    const o = await createViaAction(`Atom2 ${id}`);
    const upd = await admin.rpc("update_work_order", {
      p_id: o.id,
      p_title: `Atom3 ${id}`,
      p_description: null,
      p_priority: null as unknown as "low",
      p_type: "other",
      p_scheduled_start: null,
      p_scheduled_end: null,
    });
    expect(upd.error).not.toBeNull();
    expect(await byTitle(`Atom3 ${id}`)).toEqual([]);
    expect(await logs(o.id)).toHaveLength(1);
    expect(await history(o.id)).toHaveLength(1);
  });

  it("RN-05: técnico y anónimo son redirigidos por acciones y consulta; las RPC dan 42501 / sin permiso; RLS impide escribir", async () => {
    const o = await createViaAction(`Perm ${uid()}`);
    const { data: before } = await admin.from("work_orders").select("*").eq("id", o.id).single();
    const editForm = form({ id: o.id, title: "Hack", description: "", priority: "low", type: "other", scheduled_start: "", scheduled_end: "" });

    for (const [client, target] of [
      [tech, "REDIRECT:/my-orders"],
      [anonClient(), "REDIRECT:/login"],
    ] as const) {
      as(client);
      await expect(createWorkOrderAction(idleForm, createForm("Hack"))).rejects.toThrow(target);
      await expect(updateWorkOrderAction(idleForm, editForm)).rejects.toThrow(target);
      await expect(assignWorkOrderAction(idle, form({ id: o.id, technician_id: SEED.tech1 }))).rejects.toThrow(target);
      await expect(cancelWorkOrderAction(idle, form({ id: o.id }))).rejects.toThrow(target);
      await expect(listWorkOrders(parseWorkOrderFilters({}))).rejects.toThrow(target);

      const calls = [
        client.rpc("create_work_order", { p_client_id: clientId, p_title: "Hack", p_description: null, p_priority: "low", p_type: "other", p_scheduled_start: null, p_scheduled_end: null, p_technician_id: null }),
        client.rpc("update_work_order", { p_id: o.id, p_title: "Hack", p_description: null, p_priority: "low", p_type: "other", p_scheduled_start: null, p_scheduled_end: null }),
        client.rpc("assign_work_order", { p_id: o.id, p_technician_id: SEED.tech1 }),
        client.rpc("cancel_work_order", { p_id: o.id }),
      ];
      for (const { error } of await Promise.all(calls)) {
        expect(error?.code).toBe("42501");
        expect(error?.message).toMatch(client === tech ? /RN-05/ : /permission denied for function/);
      }
    }

    // RLS: el técnico no ve órdenes ajenas ni las modifica por API.
    const seen = await tech.from("work_orders").select("id").eq("id", o.id);
    expect(seen.data ?? []).toEqual([]);
    const upd = await tech.from("work_orders").update({ title: "Hack" }).eq("id", o.id).select("id");
    expect(upd.data ?? []).toEqual([]);

    const { data: after } = await admin.from("work_orders").select("*").eq("id", o.id).single();
    expect(after).toEqual(before);
    expect(await byTitle("Hack")).toEqual([]);
    expect(await logs(o.id)).toHaveLength(1);
  });
});

describe("Issue #53 · tipo de orden obligatorio", () => {
  const typeOf = async (id: string) =>
    (await admin.from("work_orders").select("type").eq("id", id).single()).data?.type;

  it("RPC, acción y BD exigen un tipo válido; se persiste al crear y editar; el técnico no lo cambia", async () => {
    const id = uid();
    const base = { p_client_id: clientId, p_title: `Tipo ${id}`, p_description: null, p_priority: "low", p_scheduled_start: null, p_scheduled_end: null, p_technician_id: null };

    // Firma antigua sin p_type: ya no existe.
    const noType = await admin.rpc("create_work_order", base);
    expect(noType.error).not.toBeNull();
    expect(noType.error?.code).toBe("PGRST202");
    // p_type null → NOT NULL (23502); valor fuera del enum → 22P02.
    expect((await admin.rpc("create_work_order", { ...base, p_type: null })).error?.code).toBe("23502");
    expect((await admin.rpc("create_work_order", { ...base, p_type: "gardening" })).error?.code).toBe("22P02");
    const oldUpd = await admin.rpc("update_work_order", { p_id: clientId, p_title: "x", p_description: null, p_priority: "low", p_scheduled_start: null, p_scheduled_end: null });
    expect(oldUpd.error?.code).toBe("PGRST202");
    expect(await byTitle(`Tipo ${id}`)).toEqual([]);

    // Inserción directa sin tipo: la columna no tiene default.
    const direct = await admin.from("work_orders").insert({ title: `Tipo ${id}`, client_id: clientId, created_by: SEED.adminProfile });
    expect(direct.error?.code).toBe("23502");

    // Server Action: sin tipo o con tipo inválido → error de campo y nada en BD.
    as(admin);
    const missing = form(Object.fromEntries([...createForm(`Tipo ${id}`).entries()].filter(([k]) => k !== "type")) as Record<string, string>);
    const r1 = await createWorkOrderAction(idleForm, missing);
    expect(r1.status).toBe("error");
    expect(r1.fieldErrors.type).toBeTruthy();
    const r2 = await createWorkOrderAction(idleForm, createForm(`Tipo ${id}`, { type: "gardening" }));
    expect(r2.fieldErrors.type).toBeTruthy();
    expect(await byTitle(`Tipo ${id}`)).toEqual([]);

    // Crear y editar con tipo válido persiste.
    const o = await createViaAction(`Tipo ${id}`, { type: "electrical" });
    expect(await typeOf(o.id)).toBe("electrical");
    as(admin);
    const upd = { id: o.id, title: `Tipo ${id}`, description: "", priority: "low", scheduled_start: "", scheduled_end: "" };
    const e1 = await updateWorkOrderAction(idleForm, form(upd));
    expect(e1.fieldErrors.type).toBeTruthy();
    const e2 = await updateWorkOrderAction(idleForm, form({ ...upd, type: "locksmith" }));
    expect(e2.status, e2.message ?? "").toBe("success");
    expect(await typeOf(o.id)).toBe("locksmith");

    // RN-05: el técnico asignado no puede cambiar type (ni en curso).
    const inProg = await createInProgressOrder(admin, tech);
    const t = await tech.from("work_orders").update({ type: "hvac" }).eq("id", inProg).select("id");
    expect(t.error?.code).toBe("42501");
    expect(await typeOf(inProg)).toBe("other");
  });
});
