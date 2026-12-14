// @vitest-environment node
// Issue #9 · CA-2…CA-7 (docs/SPEC.md §4–§5, docs/DATABASE.md). Sesiones reales por rol: se prueba RLS.
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import {
  SEED,
  anonClient,
  createClientRow,
  createInProgressOrder,
  createInactiveTechnician,
  createOrder,
  inShift,
  isoAgo,
  isoAhead,
  serviceClient,
  signIn,
} from "./helpers";

let admin: SupabaseClient;
let tech1: SupabaseClient;

beforeAll(async () => {
  admin = await signIn("admin@flow.local");
  tech1 = await signIn("tecnico1@flow.local");
});

async function statusOf(id: string): Promise<string> {
  const { data, error } = await admin.from("work_orders").select("status").eq("id", id).single();
  if (error) throw new Error(error.message);
  return data.status;
}

async function timesOf(id: string): Promise<{ started_at: string | null; completed_at: string | null }> {
  const { data, error } = await admin.from("work_orders").select("started_at, completed_at").eq("id", id).single();
  if (error) throw new Error(error.message);
  return data;
}

/* Marca puesta por la BD con now() (DATABASE §4, Issue #23): a menos de 1 min del reloj local. */
function expectNow(iso: string | null) {
  expect(iso).not.toBeNull();
  expect(Math.abs(Date.parse(iso!) - Date.now())).toBeLessThan(60_000);
}

describe("Issue #9 · base de datos", () => {
  it("CA-2 RN-01: rechaza técnico inexistente/inactivo y cliente inactivo", async () => {
    const nonexistent = await admin.from("work_orders").insert({
      title: "x", type: "other", created_by: SEED.adminProfile, client_id: await createClientRow(admin),
      status: "assigned", technician_id: crypto.randomUUID(),
    });
    expect(nonexistent.error?.code).toBe("23514");

    const inactiveTech = await createInactiveTechnician(admin);
    const onInsert = await admin.from("work_orders").insert({
      title: "x", type: "other", created_by: SEED.adminProfile, client_id: await createClientRow(admin),
      status: "assigned", technician_id: inactiveTech,
    });
    expect(onInsert.error?.code).toBe("23514");

    const pending = await createOrder(admin);
    const onAssign = await admin
      .from("work_orders").update({ status: "assigned", technician_id: inactiveTech }).eq("id", pending);
    expect(onAssign.error?.code).toBe("23514");
    expect(await statusOf(pending)).toBe("pending");

    const inactiveClient = await createClientRow(admin, false);
    const onClient = await admin
      .from("work_orders").insert({ title: "x", type: "other", created_by: SEED.adminProfile, client_id: inactiveClient });
    expect(onClient.error?.code).toBe("23514");
  });

  it("CA-3 RN-02: no se completa sin técnico ni resolution_notes; completed_at lo pone la BD", async () => {
    const direct = await admin.from("work_orders").insert({
      title: "x", type: "other", created_by: SEED.adminProfile, client_id: await createClientRow(admin), status: "completed",
    });
    expect(direct.error).not.toBeNull();

    const id = await createInProgressOrder(admin, tech1);
    const startedAt = (await timesOf(id)).started_at;
    const complete = (fields: Record<string, unknown>) =>
      tech1.from("work_orders").update({ status: "completed", ...fields }).eq("id", id);

    expect((await complete({})).error).not.toBeNull(); // sin notas
    expect((await complete({ resolution_notes: "   " })).error).not.toBeNull();
    expect((await complete({ resolution_notes: "Hecho", technician_id: null })).error).not.toBeNull();
    expect(await statusOf(id)).toBe("in_progress");

    // Fechas enviadas (pasada y started_at nulo) se ignoran: completed_at = now(), started_at se conserva.
    const ok = await complete({ completed_at: isoAgo(120), started_at: null, resolution_notes: "Hecho" });
    expect(ok.error).toBeNull();
    expect(await statusOf(id)).toBe("completed");
    const t = await timesOf(id);
    expect(t.started_at).toBe(startedAt);
    expectNow(t.completed_at);
  });

  it("CA-4 RN-03: rechaza planificación incoherente; las fechas de ejecución enviadas se ignoran (now())", async () => {
    const badSchedule = await admin.from("work_orders").insert({
      title: "x", type: "other", created_by: SEED.adminProfile, client_id: await createClientRow(admin),
      scheduled_start: isoAhead(120), scheduled_end: isoAhead(60),
    });
    expect(badSchedule.error?.code).toBe("23514");

    const assigned = await createOrder(admin, { status: "assigned", technician_id: SEED.tech1 });
    const futureStart = await tech1
      .from("work_orders").update({ status: "in_progress", started_at: isoAhead(60) }).eq("id", assigned);
    expect(futureStart.error).toBeNull();
    expectNow((await timesOf(assigned)).started_at);

    const future = await tech1.from("work_orders").update({
      status: "completed", completed_at: isoAhead(60), resolution_notes: "x",
    }).eq("id", assigned);
    expect(future.error).toBeNull();
    const t = await timesOf(assigned);
    expectNow(t.completed_at);
    expect(Date.parse(t.completed_at!)).toBeGreaterThanOrEqual(Date.parse(t.started_at!));
  });

  it("CA-5 RN-04: cada cambio de estado/asignación deja historial inmutable", async () => {
    const id = await createOrder(admin, inShift()); // RN-09 (#64): franja dentro de turno
    const steps = [
      { status: "assigned", technician_id: SEED.tech1 },
      { technician_id: SEED.tech2 }, // reasignar
      { status: "pending", technician_id: null },
      { status: "cancelled" },
    ];
    for (const s of steps) {
      const { error } = await admin.from("work_orders").update(s).eq("id", id);
      expect(error).toBeNull();
    }
    const { data: history, error } = await admin
      .from("work_order_history")
      .select("id, from_status, to_status, from_technician_id, to_technician_id, changed_by")
      .eq("work_order_id", id)
      .order("created_at");
    expect(error).toBeNull();
    expect(history?.map((h) => [h.from_status, h.to_status, h.to_technician_id])).toEqual([
      [null, "pending", null],
      ["pending", "assigned", SEED.tech1],
      ["assigned", "assigned", SEED.tech2],
      ["assigned", "pending", null],
      ["pending", "cancelled", null],
    ]);
    expect(history?.every((h) => h.changed_by === SEED.adminProfile)).toBe(true);

    const rowId = history![0].id;
    const upd = await admin.from("work_order_history").update({ note: "editado" }).eq("id", rowId);
    const del = await admin.from("work_order_history").delete().eq("id", rowId);
    const ins = await admin.from("work_order_history").insert({
      work_order_id: id, to_status: "completed", changed_by: SEED.adminProfile,
    });
    expect(upd.error).not.toBeNull();
    expect(del.error).not.toBeNull();
    expect(ins.error).not.toBeNull();
    const { count } = await admin
      .from("work_order_history").select("id", { count: "exact", head: true }).eq("work_order_id", id);
    expect(count).toBe(5);
  });

  it("CA-6 RN-05: técnico solo ve/actualiza lo suyo con transiciones permitidas; sin sesión, nada", async () => {
    const mine = await createOrder(admin, { status: "assigned", technician_id: SEED.tech1 });
    const other = await createOrder(admin, { status: "assigned", technician_id: SEED.tech2 });

    const { data: visible } = await tech1.from("work_orders").select("id, technician_id");
    expect(visible?.length).toBeGreaterThan(0);
    expect(visible?.every((o) => o.technician_id === SEED.tech1)).toBe(true);
    expect(visible?.some((o) => o.id === other)).toBe(false);

    const foreign = await tech1.from("work_orders")
      .update({ status: "in_progress", started_at: isoAgo(5) }).eq("id", other).select("id");
    expect(foreign.data ?? []).toHaveLength(0);
    expect(await statusOf(other)).toBe("assigned");

    const { data: techRows } = await tech1.from("technicians").select("id");
    expect(techRows?.map((t) => t.id)).toEqual([SEED.tech1]);
    const { data: logs } = await tech1.from("activity_logs").select("id");
    expect(logs ?? []).toHaveLength(0);

    expect((await tech1.from("work_orders").update({ status: "cancelled" }).eq("id", mine)).error)
      .not.toBeNull();
    expect((await tech1.from("work_orders").update({ title: "hack" }).eq("id", mine)).error).not.toBeNull();
    expect((await tech1.from("work_orders").update({ technician_id: SEED.tech2 }).eq("id", mine)).error)
      .not.toBeNull();
    expect((await tech1.from("work_orders").insert({
      title: "x", type: "other", created_by: SEED.adminProfile, client_id: await createClientRow(admin),
    })).error).not.toBeNull();
    expect(await statusOf(mine)).toBe("assigned");

    const anon = anonClient();
    for (const table of ["profiles", "clients", "technicians", "work_orders", "work_order_history", "activity_logs"]) {
      const { data } = await anon.from(table).select("*");
      expect(data ?? [], table).toHaveLength(0);
    }
    expect((await anon.from("work_orders").update({ status: "cancelled" }).eq("id", mine).select("id")).data ?? [])
      .toHaveLength(0);
    expect(await statusOf(mine)).toBe("assigned");
  });

  it("CA-7 RN-06: borrado físico bloqueado y transiciones fuera de SPEC §4 rechazadas", async () => {
    const clientId = await createClientRow(admin);
    const orderId = await createOrder(admin, { client_id: clientId });

    for (const [table, id] of [
      ["work_orders", orderId], ["clients", clientId],
      ["technicians", SEED.tech1], ["profiles", SEED.adminProfile],
    ] as const) {
      const { error } = await admin.from(table).delete().eq("id", id);
      expect(error, table).not.toBeNull();
      const { count } = await admin.from(table).select("id", { count: "exact", head: true }).eq("id", id);
      expect(count, table).toBe(1);
    }
    const fk = await serviceClient().from("clients").delete().eq("id", clientId);
    expect(fk.error?.code).toBe("23503");

    const tryMove = (id: string, status: string) =>
      admin.from("work_orders").update({ status }).eq("id", id);
    expect((await tryMove(orderId, "in_progress")).error?.code).toBe("23514");
    expect((await tryMove(orderId, "completed")).error?.code).toBe("23514");

    const cancelled = await createOrder(admin);
    expect((await tryMove(cancelled, "cancelled")).error).toBeNull();
    expect((await tryMove(cancelled, "pending")).error?.code).toBe("23514");

    const completed = await tech1.from("work_orders").update({ status: "in_progress" })
      .eq("id", SEED.tech2CompletedOrder).select("id");
    expect(completed.data ?? []).toHaveLength(0);
    expect((await tryMove(SEED.tech2CompletedOrder, "cancelled")).error?.code).toBe("23514");
    expect(await statusOf(SEED.tech2CompletedOrder)).toBe("completed");
  });
});
