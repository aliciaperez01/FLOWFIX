// @vitest-environment node
// Issue #49 parte 2 · Server Actions y consultas de servicios y presupuestos (SPEC §3.8 F-SRV-1, F-PRE-1..3,
// RN-07, RN-08) con sesiones reales de Supabase local. Solo se sustituyen las piezas de Next que exigen petición.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { createClientRow, createOrder, SEED, signIn } from "./helpers";

const session: { client?: SupabaseClient } = {};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const actions = await import("@/lib/billing/actions");
const queries = await import("@/lib/billing/queries");
const { BILLING_ERRORS } = await import("@/lib/billing/errors");
const { totalAmounts } = await import("@/lib/billing/money");

const idle = { status: "idle" as const, message: null, fieldErrors: {}, values: {} };
const idleStatus = { status: "idle" as const, message: null };

let admin: SupabaseClient;
let tech: SupabaseClient;
let clientId: string;

const as = (client: SupabaseClient) => {
  session.client = client;
};

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

async function newService(price: string, vat = "21"): Promise<{ id: string; name: string }> {
  as(admin);
  const name = `Servicio test ${randomUUID().slice(0, 8)}`;
  const res = await actions.saveServiceAction(idle, form({ name, description: "", price, vat_rate: vat }));
  expect(res.status, res.message ?? "").toBe("success");
  const { data } = await admin.from("services").select("id").eq("name", name).single();
  return { id: data!.id, name };
}

async function newQuote(lines: { service_id: string; quantity: string }[]): Promise<{ id: string; code: string }> {
  as(admin);
  const res = await actions.saveQuoteAction(idle, form({ client_id: clientId, notes: "Notas", lines: JSON.stringify(lines) }));
  expect(res.status, res.message ?? "").toBe("success");
  const code = /PRE-\d+/.exec(res.message ?? "")![0];
  const { data } = await admin.from("quotes").select("id").eq("code", code).single();
  return { id: data!.id, code };
}

async function setLines(id: string, lines: Record<string, string>[]) {
  as(admin);
  return actions.setWorkOrderLinesAction(idle, form({ id, lines: JSON.stringify(lines) }));
}

const status = (id: string, intent: "send" | "reject") =>
  actions.changeQuoteStatusAction(idleStatus, form({ id, intent }));

beforeAll(async () => {
  admin = await signIn("admin@flow.local");
  tech = await signIn("tecnico1@flow.local");
  clientId = await createClientRow(admin);
});

describe("F-SRV-1 · servicios", () => {
  it("alta y edición con euros con coma → céntimos; activar/desactivar y filtro de estado", async () => {
    const svc = await newService("45,50", "21");
    let row = (await admin.from("services").select("unit_price_cents, vat_rate, is_active").eq("id", svc.id).single()).data!;
    expect(row).toMatchObject({ unit_price_cents: 4550, vat_rate: 21, is_active: true });

    const edit = await actions.saveServiceAction(idle, form({ id: svc.id, name: svc.name, description: "d", price: "12,5", vat_rate: "10,5" }));
    expect(edit.status, edit.message ?? "").toBe("success");
    row = (await admin.from("services").select("unit_price_cents, vat_rate, is_active").eq("id", svc.id).single()).data!;
    expect(row).toMatchObject({ unit_price_cents: 1250, vat_rate: 10.5 });

    const bad = await actions.saveServiceAction(idle, form({ name: "", description: "", price: "abc", vat_rate: "200" }));
    expect(bad.status).toBe("error");
    expect(Object.keys(bad.fieldErrors).sort()).toEqual(["name", "price", "vat_rate"]);

    const off = await actions.setServiceActiveAction(idleStatus, form({ id: svc.id, active: "false", name: svc.name }));
    expect(off.status).toBe("success");
    expect((await queries.listServices("active")).some((s) => s.id === svc.id)).toBe(false);
    expect((await queries.listServices("inactive")).some((s) => s.id === svc.id)).toBe(true);
    expect((await queries.listServices("all")).some((s) => s.id === svc.id)).toBe(true);

    // Un servicio desactivado no se añade a líneas nuevas (mensaje en español).
    const quote = await actions.saveQuoteAction(idle, form({ client_id: clientId, notes: "", lines: JSON.stringify([{ service_id: svc.id, quantity: "1" }]) }));
    expect(quote.status).toBe("error");
    expect(quote.message).toBe(BILLING_ERRORS.serviceInactive);

    const on = await actions.setServiceActiveAction(idleStatus, form({ id: svc.id, active: "true", name: svc.name }));
    expect(on.status).toBe("success");
    expect((await queries.listServices("active")).some((s) => s.id === svc.id)).toBe(true);
  });
});

describe("F-PRE-1..3 · presupuestos", () => {
  it("alta con líneas y totales según la fórmula; filtros por estado y cliente; RN-08 precio congelado", async () => {
    const a = await newService("33,33", "21");
    const b = await newService("10,05", "10,5");
    const q = await newQuote([{ service_id: a.id, quantity: "1,5" }, { service_id: b.id, quantity: "0,1" }]);

    const mine = await queries.listQuotes({ status: "draft", client: clientId });
    const row = mine.find((x) => x.id === q.id)!;
    expect(row.status).toBe("draft");
    expect(row.lines).toHaveLength(2);
    expect(row.amounts).toEqual(totalAmounts(row.lines));
    expect(row.amounts).toEqual({ base_cents: 5101, vat_cents: 1061, total_cents: 6162 });
    expect((await queries.listQuotes({ status: "all", client: clientId })).every((x) => x.client_id === clientId)).toBe(true);
    expect((await queries.listQuotes({ status: "sent", client: clientId })).some((x) => x.id === q.id)).toBe(false);

    // RN-08: cambiar el precio del servicio no altera la línea existente.
    await actions.saveServiceAction(idle, form({ id: a.id, name: a.name, description: "", price: "99", vat_rate: "21" }));
    const after = (await queries.listQuotes({ status: "draft", client: clientId })).find((x) => x.id === q.id)!;
    expect(after.lines.find((l) => l.service_id === a.id)!.unit_price_cents).toBe(3333);
  });

  it("enviar sin líneas → mensaje en español; enviado queda en solo lectura; aceptar crea orden y enlaza", async () => {
    const empty = await newQuote([]);
    const noLines = await status(empty.id, "send");
    expect(noLines).toEqual({ status: "error", message: BILLING_ERRORS.noLines });

    const svc = await newService("100");
    const q = await newQuote([{ service_id: svc.id, quantity: "2" }]);
    expect((await status(q.id, "send")).status).toBe("success");

    const edit = await actions.saveQuoteAction(idle, form({ id: q.id, client_id: clientId, notes: "x", lines: JSON.stringify([{ service_id: svc.id, quantity: "5" }]) }));
    expect(edit.status).toBe("error");
    expect(edit.message).toBe(BILLING_ERRORS.notDraft);

    const accepted = await actions.acceptQuoteAction(
      { ...idle },
      form({ id: q.id, title: "Orden desde presupuesto", description: "", priority: "medium", type: "other", scheduled_start: "", scheduled_end: "" }),
    );
    expect(accepted.status, accepted.message ?? "").toBe("success");
    const orderId = accepted.workOrder!.id;
    const quote = (await admin.from("quotes").select("status, work_order_id").eq("id", q.id).single()).data!;
    expect(quote).toEqual({ status: "accepted", work_order_id: orderId });
    const order = (await admin.from("work_orders").select("status, client_id").eq("id", orderId).single()).data!;
    expect(order).toEqual({ status: "pending", client_id: clientId });
    const lines = (await admin.from("work_order_lines").select("quantity, unit_price_cents").eq("work_order_id", orderId)).data!;
    expect(lines).toEqual([{ quantity: 2, unit_price_cents: 10000 }]);
    const listed = (await queries.listQuotes({ status: "accepted", client: clientId })).find((x) => x.id === q.id)!;
    expect(listed.work_order).toEqual({ id: orderId, code: accepted.workOrder!.code });

    // Estados finales: ni rechazar ni volver a aceptar.
    expect((await status(q.id, "reject")).message).toBe(BILLING_ERRORS.transition);
  });

  it("rechazar un borrador", async () => {
    const svc = await newService("5");
    const q = await newQuote([{ service_id: svc.id, quantity: "1" }]);
    expect(await status(q.id, "reject")).toEqual({ status: "success", message: `Presupuesto ${q.code} rechazado.` });
    expect((await admin.from("quotes").select("status").eq("id", q.id).single()).data!.status).toBe("rejected");
  });
});

describe("Registro · seed de #49 (criterio 6)", () => {
  it("ningún borrador tiene fecha de envío/decisión ni entrada «send» en el registro", async () => {
    const { data: drafts } = await admin.from("quotes").select("id, sent_at, decided_at").eq("status", "draft");
    expect(drafts!.length).toBeGreaterThan(0);
    expect(drafts!.filter((q) => q.sent_at || q.decided_at)).toEqual([]);
    const { data: sends } = await admin
      .from("activity_logs")
      .select("entity_id")
      .eq("entity_type", "quote")
      .eq("action", "send")
      .in("entity_id", drafts!.map((q) => q.id));
    expect(sends).toEqual([]);
  });
});

describe("F-OT-7 / RN-08 · líneas de la orden (ronda 2)", () => {
  it("las existentes conservan nombre, precio e IVA aunque cambie el catálogo o se desactive; las nuevas toman el precio actual; las omitidas se borran", async () => {
    const a = await newService("10", "21");
    const b = await newService("20", "10");
    const c = await newService("5", "21");
    const id = await createOrder(admin, { client_id: clientId });
    let res = await setLines(id, [{ service_id: a.id, quantity: "2" }, { service_id: b.id, quantity: "1" }]);
    expect(res.status, res.message ?? "").toBe("success");
    const first = await queries.getWorkOrderBilling(id);
    expect(first.lines.map((l) => [l.description, l.unit_price_cents, Number(l.vat_rate), Number(l.quantity)])).toEqual([[a.name, 1000, 21, 2], [b.name, 2000, 10, 1]]);
    expect(first.amounts).toEqual(totalAmounts(first.lines.map((l) => ({ ...l, quantity: Number(l.quantity), vat_rate: Number(l.vat_rate) }))));
    expect(first.quote).toBeNull();
    const lineA = first.lines[0];

    // Cambia el catálogo: A sube de precio, IVA y nombre, y se desactiva.
    const upd = await admin.rpc("update_service", { p_id: a.id, p_name: `${a.name} nuevo`, p_description: null, p_unit_price_cents: 9900, p_vat_rate: 4 });
    expect(upd.error).toBeNull();
    expect((await actions.setServiceActiveAction(idleStatus, form({ id: a.id, active: "false", name: a.name }))).status).toBe("success");

    // Conserva A (con su id, otra cantidad), omite B, añade C.
    res = await setLines(id, [{ id: lineA.id, service_id: a.id, quantity: "3" }, { service_id: c.id, quantity: "1" }]);
    expect(res.status, res.message ?? "").toBe("success");
    const second = await queries.getWorkOrderBilling(id);
    expect(second.lines.map((l) => [l.id === lineA.id, l.description, l.unit_price_cents, Number(l.vat_rate), Number(l.quantity)])).toEqual([
      [true, a.name, 1000, 21, 3],
      [false, c.name, 500, 21, 1],
    ]);
    expect(second.amounts.base_cents).toBe(3500);

    // Intentos de saltárselo: A desactivado como línea nueva (sin id, o con el id de una línea de OTRA orden) → SERVICE_INACTIVE y nada cambia.
    const other = await createOrder(admin, { client_id: clientId });
    for (const bad of [
      [{ service_id: a.id, quantity: "1" }],
      [{ id: lineA.id, service_id: a.id, quantity: "1" }],
    ]) {
      const target = "id" in bad[0] ? other : id;
      const r = await setLines(target, bad);
      expect(r.status).toBe("error");
      expect(r.message).toBe(BILLING_ERRORS.serviceInactive);
    }
    // Mismo id con otro servicio: es línea nueva con el precio de C.
    res = await setLines(id, [{ id: lineA.id, service_id: c.id, quantity: "1" }]);
    expect(res.status).toBe("success");
    const third = await queries.getWorkOrderBilling(id);
    expect(third.lines.map((l) => [l.description, l.unit_price_cents])).toEqual([[c.name, 500]]);
  });

  it("orden desde presupuesto enlaza su código; completada: solo lectura con mensaje en español", async () => {
    const svc = await newService("12");
    const q = await newQuote([{ service_id: svc.id, quantity: "1" }]);
    expect((await status(q.id, "send")).status).toBe("success");
    const acc = await actions.acceptQuoteAction({ ...idle }, form({ id: q.id, title: "Desde PRE", description: "", priority: "low", type: "other", scheduled_start: "", scheduled_end: "" }));
    expect(acc.status, acc.message ?? "").toBe("success");
    const billing = await queries.getWorkOrderBilling(acc.workOrder!.id);
    expect(billing.quote?.code).toBe(q.code);
    expect(billing.lines).toHaveLength(1);

    const id = await createOrder(admin, { client_id: clientId, status: "assigned", technician_id: SEED.tech1 });
    expect((await setLines(id, [{ service_id: svc.id, quantity: "1" }])).status).toBe("success");
    for (const st of ["in_progress", "completed"]) {
      const { error } = await tech.from("work_orders").update({ status: st, ...(st === "completed" ? { resolution_notes: "Hecho" } : {}) }).eq("id", id);
      expect(error).toBeNull();
    }
    const r = await setLines(id, []);
    expect(r.status).toBe("error");
    expect(r.message).toBe(BILLING_ERRORS.orderLinesLocked);
    expect((await queries.getWorkOrderBilling(id)).lines).toHaveLength(1);
  });
});

describe("RN-07 · el técnico no ve ni gestiona precios", () => {
  it("las acciones y consultas lo redirigen y la RLS no le devuelve filas", async () => {
    const svc = await newService("7");
    const q = await newQuote([{ service_id: svc.id, quantity: "1" }]);
    const ownOrder = await createOrder(admin, { client_id: clientId, status: "assigned", technician_id: SEED.tech1 });
    await setLines(ownOrder, [{ service_id: svc.id, quantity: "1" }]);
    as(tech);
    const calls: (() => Promise<unknown>)[] = [
      () => actions.saveServiceAction(idle, form({ name: "Hack", description: "", price: "1", vat_rate: "21" })),
      () => actions.setServiceActiveAction(idleStatus, form({ id: svc.id, active: "false", name: "x" })),
      () => actions.saveQuoteAction(idle, form({ client_id: clientId, notes: "", lines: "[]" })),
      () => status(q.id, "send"),
      () => actions.acceptQuoteAction({ ...idle }, form({ id: q.id, title: "x", description: "", priority: "low", type: "other", scheduled_start: "", scheduled_end: "" })),
      () => queries.listServices("all"),
      () => queries.listQuotes({ status: "all", client: "all" }),
      // Ronda 2 (F-OT-7): importe y líneas de una orden, aunque sea suya.
      () => queries.getWorkOrderBilling(ownOrder),
      () => actions.setWorkOrderLinesAction(idle, form({ id: ownOrder, lines: JSON.stringify([{ service_id: svc.id, quantity: "1" }]) })),
    ];
    for (const call of calls) await expect(call()).rejects.toThrow("REDIRECT:/my-orders");

    for (const table of ["services", "quotes", "quote_lines", "work_order_lines"]) {
      const { data } = await tech.from(table).select("*").limit(5);
      expect(data ?? [], table).toEqual([]);
    }
    const { error } = await tech.rpc("create_service", { p_name: "Hack", p_description: null, p_unit_price_cents: 1, p_vat_rate: 21 });
    expect(error?.code).toBe("42501");
    // Nada cambió.
    expect((await admin.from("quotes").select("status").eq("id", q.id).single()).data!.status).toBe("draft");
    expect((await admin.from("services").select("is_active").eq("id", svc.id).single()).data!.is_active).toBe(true);
    expect((await admin.from("work_order_lines").select("id").eq("work_order_id", ownOrder)).data).toHaveLength(1);
  });
});
