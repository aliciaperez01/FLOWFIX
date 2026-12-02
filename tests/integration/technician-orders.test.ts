// @vitest-environment node
// Issue #23 · Vista del técnico (SPEC F-OT-4, F-OT-5, §4, RN-02..05; DATABASE §4 «Marcas de tiempo del técnico»).
// Server Actions y consultas reales sobre Supabase local; solo se sustituyen las piezas de Next.
// Las órdenes se crean aquí con títulos únicos; las del seed solo se leen.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { anonClient, createClientRow, createOrder, isoAgo, SEED, signIn } from "./helpers";

const session: { client?: SupabaseClient } = {};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const { startWorkOrderAction, completeWorkOrderAction } = await import("@/lib/work-orders/actions");
const { listMyWorkOrders, getMyWorkOrder } = await import("@/lib/work-orders/queries");

const TECH1_PROFILE = "00000000-0000-4000-a000-000000000002";
const idle = { status: "idle" as const, message: null };
const idleComplete = { ...idle, fieldError: null, notes: "" };

let admin: SupabaseClient;
let tech1: SupabaseClient;
let tech2: SupabaseClient;
let clientId: string;

beforeAll(async () => {
  admin = await signIn("admin@flow.local");
  tech1 = await signIn("tecnico1@flow.local");
  tech2 = await signIn("tecnico2@flow.local");
  clientId = await createClientRow(admin);
});

const as = (client: SupabaseClient) => {
  session.client = client;
};
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};
const order = (title: string, technician = SEED.tech1, priority = "medium") =>
  createOrder(admin, { title, client_id: clientId, status: "assigned", technician_id: technician, priority });
const start = (id: string) => startWorkOrderAction(idle, form({ id }));
const complete = (id: string, notes: string) =>
  completeWorkOrderAction(idleComplete, form({ id, resolution_notes: notes }));

async function row(id: string) {
  const { data, error } = await admin
    .from("work_orders")
    .select("status, started_at, completed_at, resolution_notes")
    .eq("id", id)
    .single();
  if (error) throw new Error(error.message);
  return data;
}

function expectNow(iso: string | null) {
  expect(iso).not.toBeNull();
  expect(Math.abs(Date.parse(iso!) - Date.now())).toBeLessThan(60_000);
}

describe("Issue #23 · vista del técnico", () => {
  it("CA-1 F-OT-4: lista solo sus órdenes, urgentes primero; el filtro activas/completadas/todas funciona", async () => {
    const tag = randomUUID();
    const low = await order(`Tec baja ${tag}`, SEED.tech1, "low");
    const urgent = await order(`Tec urgente ${tag}`, SEED.tech1, "urgent");
    const foreign = await order(`Tec ajena ${tag}`, SEED.tech2, "urgent");

    as(tech1);
    const active = await listMyWorkOrders("active");
    const ids = active.map((o) => o.id);
    expect(ids).toContain(low);
    expect(ids).toContain(urgent);
    expect(ids).not.toContain(foreign);
    expect(ids.indexOf(urgent)).toBeLessThan(ids.indexOf(low));
    expect(active.every((o) => o.status === "assigned" || o.status === "in_progress")).toBe(true);

    const all = (await listMyWorkOrders("all")).map((o) => o.id);
    expect(all).not.toContain(foreign);
    expect(all).not.toContain(SEED.tech2CompletedOrder);

    const completed = await listMyWorkOrders("completed");
    expect(completed.every((o) => o.status === "completed")).toBe(true);
    expect(completed.map((o) => o.id)).not.toContain(low);
  });

  it("CA-3/CA-4 F-OT-5 RN-04: iniciar y completar ponen las marcas con now() y dejan historial", async () => {
    const id = await order(`Tec flujo ${randomUUID()}`);
    as(tech1);

    expect((await start(id)).status).toBe("success");
    const started = await row(id);
    expect(started.status).toBe("in_progress");
    expectNow(started.started_at);

    expect((await complete(id, "Cambiada la pieza")).status).toBe("success");
    const done = await row(id);
    expect(done.status).toBe("completed");
    expect(done.resolution_notes).toBe("Cambiada la pieza");
    expectNow(done.completed_at);
    expect(done.started_at).toBe(started.started_at);

    const detail = await getMyWorkOrder(id);
    expect(detail?.status).toBe("completed");

    const { data: history } = await admin
      .from("work_order_history")
      .select("from_status, to_status, changed_by")
      .eq("work_order_id", id)
      .order("created_at");
    expect(history?.slice(-2)).toEqual([
      { from_status: "assigned", to_status: "in_progress", changed_by: TECH1_PROFILE },
      { from_status: "in_progress", to_status: "completed", changed_by: TECH1_PROFILE },
    ]);
  });

  it("CA-4 RN-02: completar sin notas (vacías o en blanco) se rechaza y la orden sigue en curso", async () => {
    const id = await order(`Tec sin notas ${randomUUID()}`);
    as(tech1);
    await start(id);

    for (const notes of ["", "   "]) {
      const res = await complete(id, notes);
      expect(res.status).toBe("error");
      expect(res.fieldError).toBeTruthy();
    }
    // Saltándose la acción: la BD también lo rechaza.
    const direct = await tech1.from("work_orders").update({ status: "completed" }).eq("id", id);
    expect(direct.error).not.toBeNull();
    expect((await row(id)).status).toBe("in_progress");
  });

  it("CA-5 §4: transiciones no permitidas se rechazan llamando a la acción", async () => {
    const assigned = await order(`Tec trans A ${randomUUID()}`);
    const done = await order(`Tec trans B ${randomUUID()}`);
    as(tech1);
    await start(done);
    await complete(done, "ok");

    expect((await complete(assigned, "x")).status).toBe("error"); // completar una asignada
    expect((await row(assigned)).status).toBe("assigned");

    expect((await start(done)).status).toBe("error"); // iniciar una completada
    const after = await row(done);
    expect(after.status).toBe("completed");

    const inProg = await order(`Tec trans C ${randomUUID()}`);
    await start(inProg);
    const before = (await row(inProg)).started_at;
    // Reiniciar una en curso no cambia nada (la acción lo trata como no-op; ver informe): started_at intacto.
    await start(inProg);
    expect((await row(inProg)).started_at).toBe(before);
    const { data: history } = await admin.from("work_order_history").select("id").eq("work_order_id", inProg);
    expect(history).toHaveLength(2); // alta en assigned + inicio; ningún registro extra
  });

  it("CA-2/CA-5 RN-05: órdenes de otro técnico no se leen ni se modifican, ni por la acción ni por la API", async () => {
    const foreign = await order(`Tec otro ${randomUUID()}`, SEED.tech2);
    as(tech1);

    expect(await getMyWorkOrder(foreign)).toBeNull();
    expect(await getMyWorkOrder(randomUUID())).toBeNull();
    expect(await getMyWorkOrder("no-es-uuid")).toBeNull();
    expect((await start(foreign)).status).toBe("error");

    as(tech2);
    await start(foreign);
    as(tech1);
    expect((await complete(foreign, "intrusión")).status).toBe("error");

    const direct = await tech1
      .from("work_orders")
      .update({ status: "completed", resolution_notes: "intrusión" })
      .eq("id", foreign)
      .select("id");
    expect(direct.data ?? []).toHaveLength(0);
    const r = await row(foreign);
    expect(r.status).toBe("in_progress");
    expect(r.resolution_notes).toBeNull();
  });

  it("CA-6 RN-05: anónimo y admin son redirigidos por el guard; anónimo no ve órdenes por la API", async () => {
    const id = await order(`Tec anon ${randomUUID()}`);

    as(anonClient());
    await expect(listMyWorkOrders("all")).rejects.toThrow("REDIRECT:/login");
    await expect(start(id)).rejects.toThrow("REDIRECT:/login");
    await expect(complete(id, "x")).rejects.toThrow("REDIRECT:/login");

    as(admin);
    await expect(listMyWorkOrders("all")).rejects.toThrow("REDIRECT:/dashboard");
    await expect(start(id)).rejects.toThrow("REDIRECT:/dashboard");

    const anon = anonClient();
    expect((await anon.from("work_orders").select("id").eq("id", id)).data ?? []).toHaveLength(0);
    await anon.from("work_orders").update({ status: "in_progress" }).eq("id", id);
    expect((await row(id)).status).toBe("assigned");
  });

  it("DATABASE §4 RN-03: con la orden en curso, started_at no se puede cambiar (técnico ni admin)", async () => {
    const id = await order(`Tec started ${randomUUID()}`);
    as(tech1);
    await start(id);
    const original = (await row(id)).started_at;

    await tech1.from("work_orders").update({ started_at: isoAgo(600) }).eq("id", id);
    await tech1.from("work_orders").update({ started_at: null }).eq("id", id);
    await admin.from("work_orders").update({ started_at: isoAgo(600) }).eq("id", id);
    await tech1.from("work_orders").update({ resolution_notes: "parcial" }).eq("id", id);

    const r = await row(id);
    expect(r.status).toBe("in_progress");
    expect(r.started_at).toBe(original);
    expect(r.completed_at).toBeNull();
  });
});
