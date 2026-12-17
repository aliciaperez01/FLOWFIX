// @vitest-environment node
// Issue #102 · Migración 20261217300000 (DATABASE work_orders: started_at/completed_at; RN-03).
// Solo service_role puede traer sus propias marcas en la transición; authenticated (admin aal2 y
// técnico) siempre recibe now().
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

import { createClientRow, createOrder, isoAgo, SEED, serviceClient, signIn } from "./helpers";

let admin: SupabaseClient;
let tech1: SupabaseClient;
let service: SupabaseClient;
let clientId: string;

beforeAll(async () => {
  admin = await signIn("admin@flow.local");
  tech1 = await signIn("tecnico1@flow.local");
  service = serviceClient();
  clientId = await createClientRow(admin);
});

const assigned = () =>
  createOrder(admin, { title: "Orden #102 marcas", client_id: clientId, status: "assigned", technician_id: SEED.tech1 });

async function times(id: string) {
  const { data, error } = await service.from("work_orders").select("status, started_at, completed_at").eq("id", id).single();
  if (error) throw new Error(error.message);
  return data;
}

const recent = (iso: string | null) => Math.abs(Date.now() - new Date(iso!).getTime()) < 60_000;

describe("#102 marcas de tiempo traídas por service_role", () => {
  it("service_role fija started_at y completed_at en la transición", async () => {
    const id = await assigned();
    const startedAt = isoAgo(180);
    const completedAt = isoAgo(60);
    let r = await service.from("work_orders").update({ status: "in_progress", started_at: startedAt }).eq("id", id);
    expect(r.error).toBeNull();
    r = await service.from("work_orders").update({ status: "completed", completed_at: completedAt, resolution_notes: "hecho" }).eq("id", id);
    expect(r.error).toBeNull();
    const t = await times(id);
    expect(t.status).toBe("completed");
    expect(new Date(t.started_at!).getTime()).toBe(new Date(startedAt).getTime());
    expect(new Date(t.completed_at!).getTime()).toBe(new Date(completedAt).getTime());
  });

  it("service_role sin valor en la transición: now()", async () => {
    const id = await assigned();
    await service.from("work_orders").update({ status: "in_progress" }).eq("id", id);
    expect(recent((await times(id)).started_at)).toBe(true);
  });

  it("service_role fuera de una transición no cambia started_at", async () => {
    const id = await assigned();
    await service.from("work_orders").update({ status: "in_progress", started_at: isoAgo(120) }).eq("id", id);
    const before = (await times(id)).started_at;
    await service.from("work_orders").update({ started_at: isoAgo(300) }).eq("id", id);
    expect((await times(id)).started_at).toBe(before);
  });

  it("técnico (authenticated) no puede fijar started_at ni completed_at", async () => {
    const id = await assigned();
    await tech1.from("work_orders").update({ status: "in_progress", started_at: isoAgo(300) }).eq("id", id);
    await tech1
      .from("work_orders")
      .update({ status: "completed", completed_at: isoAgo(200), resolution_notes: "hecho" })
      .eq("id", id);
    const t = await times(id);
    expect(t.status).toBe("completed");
    expect(recent(t.started_at)).toBe(true);
    expect(recent(t.completed_at)).toBe(true);
  });

  it("admin aal2 (authenticated) no puede fijar started_at ni completed_at", async () => {
    const id = await assigned();
    await admin.from("work_orders").update({ status: "in_progress", started_at: isoAgo(300) }).eq("id", id);
    await admin
      .from("work_orders")
      .update({ status: "completed", completed_at: isoAgo(200), resolution_notes: "hecho" })
      .eq("id", id);
    const t = await times(id);
    // Si la política impide al admin la transición, las marcas siguen sin fijarse a mano.
    if (t.started_at) expect(recent(t.started_at)).toBe(true);
    if (t.completed_at) expect(recent(t.completed_at)).toBe(true);
  });
});
