// @vitest-environment node
// Issue #25 · Historial de una orden (SPEC F-OT-6, RN-04, RN-05; DATABASE §4 `list_my_work_order_history`).
// Server Actions, consultas y RPC reales sobre Supabase local; solo se sustituyen las piezas de Next.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { anonClient, createClientRow, SEED, shiftSlot, signIn } from "./helpers";

const session: { client?: SupabaseClient } = {};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const actions = await import("@/lib/work-orders/actions");
const { getWorkOrder, listWorkOrderHistory, listMyWorkOrderHistory } = await import("@/lib/work-orders/queries");

const ADMIN = "Ana Admin";
const TOMAS = "Tomás Técnico";
const TERESA = "Teresa Técnica";
const idle = { status: "idle" as const, message: null };
const idleForm = { ...idle, fieldErrors: {}, values: {} };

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

async function create(technician_id = "") {
  // RN-09 (#64): franja dentro del turno de mañana para poder asignar (técnicos 1 y 2 del seed).
  const slot = shiftSlot();
  const title = `Historial ${randomUUID()}`;
  as(admin);
  const res = await actions.createWorkOrderAction(
    idleForm,
    form({ client_id: clientId, title, description: "", priority: "medium", type: "other", scheduled_start: slot.localStart, scheduled_end: slot.localEnd, technician_id }),
  );
  expect(res.status, res.message ?? "").toBe("success");
  const { data } = await admin.from("work_orders").select("id").eq("title", title).single();
  return data!.id as string;
}

const pick = (e: { from_status: unknown; to_status: unknown; technician_changed: boolean; from_technician: unknown; to_technician: unknown; author: unknown }) => [
  e.from_status,
  e.to_status,
  e.technician_changed,
  e.from_technician,
  e.to_technician,
  e.author,
];

describe("Issue #25 · historial de órdenes", () => {
  it("CA-3 (y CA-1/CA-2): crear, asignar, reasignar, iniciar, completar y cancelar dejan su línea con autor y technician_changed correctos, de antiguo a reciente", async () => {
    // Orden A: creada sin técnico → asignar → reasignar → iniciar → completar.
    const a = await create();
    as(admin);
    expect((await actions.assignWorkOrderAction(idle, form({ id: a, technician_id: SEED.tech2 }))).status).toBe("success");
    expect((await actions.assignWorkOrderAction(idle, form({ id: a, technician_id: SEED.tech1 }))).status).toBe("success");
    as(tech1);
    expect((await actions.startWorkOrderAction(idle, form({ id: a }))).status).toBe("success");
    expect(
      (await actions.completeWorkOrderAction({ ...idle, fieldError: null, notes: "" }, form({ id: a, resolution_notes: "Hecho" }))).status,
    ).toBe("success");

    as(admin);
    const adminView = await listWorkOrderHistory(a);
    expect(adminView.map(pick)).toEqual([
      [null, "pending", false, null, null, ADMIN],
      ["pending", "assigned", true, null, TERESA, ADMIN],
      ["assigned", "assigned", true, TERESA, TOMAS, ADMIN],
      ["assigned", "in_progress", false, TOMAS, TOMAS, TOMAS],
      ["in_progress", "completed", false, TOMAS, TOMAS, TOMAS],
    ]);
    const times = adminView.map((e) => Date.parse(e.created_at));
    expect(times).toEqual([...times].sort((x, y) => x - y));

    // Técnico asignado: nombres de técnicos, autor «Tú»/«Administración», mismo orden.
    as(tech1);
    const techView = await listMyWorkOrderHistory(a);
    expect(techView!.map(pick)).toEqual([
      [null, "pending", false, null, null, "Administración"],
      ["pending", "assigned", true, null, TERESA, "Administración"],
      ["assigned", "assigned", true, TERESA, TOMAS, "Administración"],
      ["assigned", "in_progress", false, TOMAS, TOMAS, "Tú"],
      ["in_progress", "completed", false, TOMAS, TOMAS, "Tú"],
    ]);

    // Orden B: creada con técnico → cancelada.
    const b = await create(SEED.tech1);
    as(admin);
    expect((await actions.cancelWorkOrderAction(idle, form({ id: b }))).status).toBe("success");
    expect((await listWorkOrderHistory(b)).map(pick)).toEqual([
      [null, "assigned", true, null, TOMAS, ADMIN],
      ["assigned", "cancelled", false, TOMAS, TOMAS, ADMIN],
    ]);
  });

  it("CA-1: el admin obtiene cualquier orden; id inválido o inexistente → null (404)", async () => {
    const id = await create(SEED.tech2);
    as(admin);
    expect(await getWorkOrder(id)).toMatchObject({ id, technician_name: TERESA });
    expect(await getWorkOrder("no-es-uuid")).toBeNull();
    expect(await getWorkOrder(randomUUID())).toBeNull();
    // Un técnico no puede usar la consulta del admin.
    as(tech1);
    await expect(getWorkOrder(id)).rejects.toThrow(/REDIRECT/);
  });

  it("CA-2 / RN-05: orden ajena → null y RPC 42501; anon no ejecuta; la RPC solo expone las columnas documentadas", async () => {
    const mine = await create(SEED.tech1);
    const foreign = await create(SEED.tech2);

    as(tech1);
    expect(await listMyWorkOrderHistory(foreign)).toBeNull();
    expect(await listMyWorkOrderHistory(randomUUID())).toBeNull();
    expect(await listMyWorkOrderHistory("no-es-uuid")).toBeNull();

    const direct = await tech1.rpc("list_my_work_order_history", { p_work_order_id: foreign });
    expect(direct.error?.code).toBe("42501");
    expect(direct.data).toBeNull();

    // El admin no es técnico asignado: tampoco usa la RPC del técnico.
    expect((await admin.rpc("list_my_work_order_history", { p_work_order_id: mine })).error?.code).toBe("42501");

    const anon = await anonClient().rpc("list_my_work_order_history", { p_work_order_id: mine });
    expect(anon.error).not.toBeNull();
    expect(anon.data).toBeNull();

    // Tras reasignar, el técnico anterior deja de ver el historial.
    as(admin);
    expect((await actions.assignWorkOrderAction(idle, form({ id: mine, technician_id: SEED.tech2 }))).status).toBe("success");
    expect((await tech1.rpc("list_my_work_order_history", { p_work_order_id: mine })).error?.code).toBe("42501");

    const ok = await tech2.rpc("list_my_work_order_history", { p_work_order_id: mine });
    expect(ok.error).toBeNull();
    for (const r of ok.data!) {
      expect(Object.keys(r).sort()).toEqual(
        ["changed_by_self", "created_at", "from_status", "from_technician_name", "id", "note", "technician_changed", "to_status", "to_technician_name"],
      );
    }
    const json = JSON.stringify(ok.data);
    expect(json).not.toMatch(/@flow\.local|00000000-0000-4000-[ab]/);
  });
});
