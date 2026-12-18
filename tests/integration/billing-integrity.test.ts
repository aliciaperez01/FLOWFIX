// @vitest-environment node
// Issue #56 · Triggers de integridad de presupuestos y líneas (DATABASE §4).
// Escrituras directas (sin RPC) con el admin (RLS) y con la service_role (sin RLS): los triggers
// deben rechazarlas igual (23514 + prefijo) y los datos no deben cambiar. Regresión de las RPC de #49.
import { execSync } from "node:child_process";

import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

import { createClientRow, createInProgressOrder, createOrder, isoAhead, SEED, serviceClient, signIn } from "./helpers";

let admin: SupabaseClient;
let service: SupabaseClient;
let tech1: SupabaseClient;
let serviceId: string;
let clientId: string;

type Prefix = "QUOTE_LOCKED" | "QUOTE_TRANSITION" | "ORDER_LINES_LOCKED";

function expectRejected(error: PostgrestError | null, prefix: Prefix) {
  expect(error, `se esperaba ${prefix}`).not.toBeNull();
  expect(error!.code).toBe("23514");
  expect(error!.message).toContain(prefix);
}

const line = (quantity = 1) => [{ service_id: serviceId, quantity }];

async function rpc<T = unknown>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data as T;
}

async function draftQuote(): Promise<string> {
  const rows = await rpc<{ id: string }[]>("save_quote", {
    p_id: null, p_client_id: clientId, p_notes: "Notas", p_lines: line(),
  });
  return rows[0].id;
}

async function sentQuote(): Promise<string> {
  const id = await draftQuote();
  await rpc("send_quote", { p_id: id });
  return id;
}

async function acceptedQuote(): Promise<{ id: string; orderId: string }> {
  const id = await sentQuote();
  const rows = await rpc<{ work_order_id: string }[]>("accept_quote", {
    p_id: id, p_title: "Orden de presupuesto", p_description: null, p_priority: "medium",
    p_type: "other", p_scheduled_start: isoAhead(60), p_scheduled_end: isoAhead(120),
  });
  return { id, orderId: rows[0].work_order_id };
}

async function rejectedQuote(): Promise<string> {
  const id = await sentQuote();
  await rpc("reject_quote", { p_id: id });
  return id;
}

async function snapshot(table: "quotes" | "work_orders", id: string) {
  const fk = table === "quotes" ? "quote_id" : "work_order_id";
  const lineTable = table === "quotes" ? "quote_lines" : "work_order_lines";
  const { data: row } = await service.from(table).select("*").eq("id", id).single();
  const { data: lines } = await service.from(lineTable).select("*").eq(fk, id).order("position");
  return { row, lines };
}

async function orderWithLines(status: "completed" | "cancelled" | "open"): Promise<string> {
  const id =
    status === "completed" ? await createInProgressOrder(admin, tech1) : await createOrder(admin);
  await rpc("set_work_order_lines", { p_id: id, p_lines: line(2) });
  if (status === "completed") {
    const { error } = await tech1
      .from("work_orders").update({ status: "completed", resolution_notes: "Hecho" }).eq("id", id);
    if (error) throw new Error(`completar: ${error.message}`);
  }
  if (status === "cancelled") await rpc("cancel_work_order", { p_id: id });
  return id;
}

function lineRow(parentKey: "quote_id" | "work_order_id", parentId: string) {
  return {
    [parentKey]: parentId, service_id: serviceId, description: "Directa", quantity: 1,
    unit_price_cents: 100, vat_rate: 21, position: 9,
  };
}

beforeAll(async () => {
  admin = await signIn("admin@flow.local");
  tech1 = await signIn("tecnico1@flow.local");
  service = serviceClient();
  serviceId = await rpc<string>("create_service", {
    p_name: "Servicio #56", p_description: null, p_unit_price_cents: 1000, p_vat_rate: 21,
  });
  clientId = await createClientRow(admin);
});

describe("quotes: borrador editable", () => {
  it("admin directo edita datos y da de alta/baja líneas en draft", async () => {
    const id = await draftQuote();
    expect((await admin.from("quotes").update({ notes: "Editadas" }).eq("id", id)).error).toBeNull();
    const ins = await admin.from("quote_lines").insert(lineRow("quote_id", id)).select("id").single();
    expect(ins.error).toBeNull();
    expect((await admin.from("quote_lines").delete().eq("id", ins.data!.id)).error).toBeNull();
    const { row, lines } = await snapshot("quotes", id);
    expect(row.notes).toBe("Editadas");
    expect(lines).toHaveLength(1);
  });

  it("un presupuesto no nace fuera de draft (admin y service_role)", async () => {
    for (const client of [admin, service]) {
      const { error } = await client.from("quotes").insert({
        client_id: clientId, created_by: SEED.adminProfile, status: "sent", sent_at: new Date().toISOString(),
      });
      expectRejected(error, "QUOTE_TRANSITION");
    }
  });
});

describe.each([
  ["admin", () => admin],
  ["service_role", () => service],
])("quotes enviados y cerrados · %s", (_name, getClient) => {
  it("sent: datos y líneas bloqueados; solo transiciones válidas", async () => {
    const c = getClient();
    const id = await sentQuote();
    const before = await snapshot("quotes", id);
    const otherClient = await createClientRow(admin);

    expectRejected((await c.from("quotes").update({ notes: "x" }).eq("id", id)).error, "QUOTE_LOCKED");
    expectRejected((await c.from("quotes").update({ client_id: otherClient }).eq("id", id)).error, "QUOTE_LOCKED");
    expectRejected((await c.from("quotes").update({ code: "PRE-X" }).eq("id", id)).error, "QUOTE_LOCKED");
    expectRejected((await c.from("quotes").update({ status: "draft" }).eq("id", id)).error, "QUOTE_TRANSITION");
    // accepted sin orden: lo rechaza el trigger (o el CHECK si llegara); exigimos el trigger.
    expectRejected(
      (await c.from("quotes").update({ status: "accepted", decided_at: new Date().toISOString() }).eq("id", id)).error,
      "QUOTE_TRANSITION",
    );
    expectRejected((await c.from("quote_lines").insert(lineRow("quote_id", id))).error, "QUOTE_LOCKED");
    expectRejected((await c.from("quote_lines").delete().eq("quote_id", id)).error, "QUOTE_LOCKED");
    if (c === service) {
      expectRejected((await c.from("quote_lines").update({ quantity: 5 }).eq("quote_id", id)).error, "QUOTE_LOCKED");
    }
    expect(await snapshot("quotes", id)).toEqual(before);

    // Transición válida directa: sent → rejected.
    const ok = await c.from("quotes").update({ status: "rejected", decided_at: new Date().toISOString() }).eq("id", id);
    expect(ok.error).toBeNull();
    expect((await snapshot("quotes", id)).row.status).toBe("rejected");
  });

  it("accepted y rejected: inmutables, sin cambio de estado ni líneas", async () => {
    const c = getClient();
    const accepted = (await acceptedQuote()).id;
    const rejected = await rejectedQuote();
    for (const id of [accepted, rejected]) {
      const before = await snapshot("quotes", id);
      for (const status of ["draft", "sent", "accepted", "rejected"]) {
        if (status === before.row.status) continue;
        expectRejected((await c.from("quotes").update({ status }).eq("id", id)).error, "QUOTE_LOCKED");
      }
      expectRejected((await c.from("quotes").update({ notes: "x" }).eq("id", id)).error, "QUOTE_LOCKED");
      expectRejected(
        (await c.from("quotes").update({ decided_at: new Date().toISOString() }).eq("id", id)).error,
        "QUOTE_LOCKED",
      );
      expectRejected((await c.from("quote_lines").insert(lineRow("quote_id", id))).error, "QUOTE_LOCKED");
      expectRejected((await c.from("quote_lines").delete().eq("quote_id", id)).error, "QUOTE_LOCKED");
      if (c === service) {
        expectRejected((await c.from("quote_lines").update({ quantity: 5 }).eq("quote_id", id)).error, "QUOTE_LOCKED");
      }
      expect(await snapshot("quotes", id)).toEqual(before);
    }
  });

  it("work_order_lines de órdenes completed/cancelled: INSERT/UPDATE/DELETE rechazados", async () => {
    const c = getClient();
    for (const status of ["completed", "cancelled"] as const) {
      const id = await orderWithLines(status);
      const before = await snapshot("work_orders", id);
      expect(before.lines).toHaveLength(1);
      expectRejected((await c.from("work_order_lines").insert(lineRow("work_order_id", id))).error, "ORDER_LINES_LOCKED");
      expectRejected((await c.from("work_order_lines").delete().eq("work_order_id", id)).error, "ORDER_LINES_LOCKED");
      if (c === service) {
        expectRejected(
          (await c.from("work_order_lines").update({ quantity: 9 }).eq("work_order_id", id)).error,
          "ORDER_LINES_LOCKED",
        );
      }
      expect(await snapshot("work_orders", id)).toEqual(before);
    }
  });
});

describe("work_order_lines: mover líneas entre órdenes (service_role, sin RLS)", () => {
  it("de bloqueada a editable y de editable a bloqueada: rechazado", async () => {
    const locked = await orderWithLines("completed");
    const open = await orderWithLines("open");
    const beforeLocked = await snapshot("work_orders", locked);
    const beforeOpen = await snapshot("work_orders", open);

    expectRejected(
      (await service.from("work_order_lines").update({ work_order_id: open }).eq("work_order_id", locked)).error,
      "ORDER_LINES_LOCKED",
    );
    expectRejected(
      (await service.from("work_order_lines").update({ work_order_id: locked }).eq("work_order_id", open)).error,
      "ORDER_LINES_LOCKED",
    );
    expect(await snapshot("work_orders", locked)).toEqual(beforeLocked);
    expect(await snapshot("work_orders", open)).toEqual(beforeOpen);

    // Dentro de una orden abierta, la edición directa sigue permitida.
    expect((await service.from("work_order_lines").update({ quantity: 3 }).eq("work_order_id", open)).error).toBeNull();
  });

  it("quote_lines: mover de borrador a enviado y viceversa, rechazado", async () => {
    const draft = await draftQuote();
    const sent = await sentQuote();
    const beforeDraft = await snapshot("quotes", draft);
    const beforeSent = await snapshot("quotes", sent);
    expectRejected(
      (await service.from("quote_lines").update({ quote_id: sent }).eq("quote_id", draft)).error,
      "QUOTE_LOCKED",
    );
    expectRejected(
      (await service.from("quote_lines").update({ quote_id: draft }).eq("quote_id", sent)).error,
      "QUOTE_LOCKED",
    );
    expect(await snapshot("quotes", draft)).toEqual(beforeDraft);
    expect(await snapshot("quotes", sent)).toEqual(beforeSent);
  });
});

describe("regresión: RPC de #49 y ciclo de la orden", () => {
  it("save → send → accept crea orden con líneas; reject funciona", async () => {
    const { id, orderId } = await acceptedQuote();
    const q = await snapshot("quotes", id);
    expect(q.row).toMatchObject({ status: "accepted", work_order_id: orderId });
    expect(q.row.sent_at).not.toBeNull();
    expect(q.row.decided_at).not.toBeNull();
    const o = await snapshot("work_orders", orderId);
    const services = (lines: { service_id: string }[] | null) => (lines ?? []).map((l) => l.service_id);
    expect(services(o.lines)).toEqual(services(q.lines));
    expect(o.lines).toHaveLength(1);

    const draft = await draftQuote();
    await rpc("save_quote", { p_id: draft, p_client_id: clientId, p_notes: "Cambio", p_lines: line(3) });
    await rpc("reject_quote", { p_id: draft });
    expect((await snapshot("quotes", draft)).row.status).toBe("rejected");
  });

  it("set_work_order_lines en orden abierta; completar y cancelar con líneas", async () => {
    const completed = await orderWithLines("completed");
    const cancelled = await orderWithLines("cancelled");
    expect((await snapshot("work_orders", completed)).row.status).toBe("completed");
    expect((await snapshot("work_orders", cancelled)).row.status).toBe("cancelled");
    expect((await snapshot("work_orders", completed)).lines).toHaveLength(1);

    const { error } = await admin.rpc("set_work_order_lines", { p_id: completed, p_lines: line() });
    expect(error?.code).toBe("23514");
  });
});

// ---------------------------------------------------------------------------
// Ampliación #56: sin borrado físico ni vaciado; coherencia de cliente; envío con líneas.
// ---------------------------------------------------------------------------
type Code = "QUOTE_CLIENT_MISMATCH" | "QUOTE_NO_LINES";

function expectCheck(error: PostgrestError | null, prefix: Code) {
  expect(error, `se esperaba ${prefix}`).not.toBeNull();
  expect(error!.code).toBe("23514");
  expect(error!.message).toContain(prefix);
}

/** Ejecuta SQL como service_role dentro de una transacción que siempre se deshace. */
function sqlAsServiceRole(statement: string): { ok: boolean; output: string } {
  const container = execSync('docker ps --filter "name=supabase_db_" --format "{{.Names}}"', {
    encoding: "utf8",
  }).trim().split(/\r?\n/)[0];
  const sql = `begin; set local role service_role; ${statement}; rollback;`;
  try {
    const output = execSync(
      `docker exec ${container} psql -U postgres -d postgres -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "${sql}"`,
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    return { ok: true, output };
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string };
    return { ok: false, output: `${err.stdout ?? ""}${err.stderr ?? ""}` };
  }
}

describe("ampliación #56", () => {
  it("criterio 1: DELETE de quotes y work_orders rechazado (42501); líneas de padre editable sí se borran", async () => {
    const quote = await sentQuote();
    const order = await orderWithLines("open");
    const beforeQuote = await snapshot("quotes", quote);
    const beforeOrder = await snapshot("work_orders", order);

    for (const c of [admin, service]) {
      const q = await c.from("quotes").delete().eq("id", quote);
      expect(q.error?.code, "DELETE quotes").toBe("42501");
      const o = await c.from("work_orders").delete().eq("id", order);
      expect(o.error?.code, "DELETE work_orders").toBe("42501");
    }
    expect(await snapshot("quotes", quote)).toEqual(beforeQuote);
    expect(await snapshot("work_orders", order)).toEqual(beforeOrder);

    // Líneas sueltas de padres editables: se borran (admin con RLS y service_role).
    const draft = await draftQuote();
    for (const c of [admin, service]) {
      const ins = await service.from("work_order_lines").insert(lineRow("work_order_id", order)).select("id").single();
      expect(ins.error).toBeNull();
      expect((await c.from("work_order_lines").delete().eq("id", ins.data!.id).select("id")).data).toHaveLength(1);
      const ql = await service.from("quote_lines").insert(lineRow("quote_id", draft)).select("id").single();
      expect(ql.error).toBeNull();
      expect((await c.from("quote_lines").delete().eq("id", ql.data!.id).select("id")).data).toHaveLength(1);
    }
    expect((await snapshot("work_orders", order)).lines).toEqual(beforeOrder.lines);
  });

  it("criterio 2: TRUNCATE de quotes, quote_lines, work_order_lines y work_orders rechazado (service_role)", async () => {
    // Trigger BEFORE TRUNCATE activo con prevent_physical_delete en las cuatro tablas.
    const tables = ["quotes", "quote_lines", "work_order_lines", "work_orders"];
    const catalog = sqlAsServiceRole(
      "select c.relname from pg_trigger t join pg_class c on c.oid = t.tgrelid " +
        "join pg_proc p on p.oid = t.tgfoid where (t.tgtype & 32) <> 0 and t.tgenabled = 'O' " +
        "and p.proname = 'prevent_physical_delete' and c.relnamespace = 'public'::regnamespace",
    );
    expect(catalog.ok).toBe(true);
    for (const table of tables) expect(catalog.output, table).toMatch(new RegExp(`^\\s*${table}\\s*$`, "m"));

    // Vaciado real en una tabla hoja (sin CASCADE: no bloquea otras tablas en la batería paralela).
    // Se comprueban líneas propias: otros archivos insertan en paralelo y el recuento global varía (#121).
    const quote = await draftQuote();
    const before = await snapshot("quotes", quote);
    expect(before.lines).toHaveLength(1);
    const r = sqlAsServiceRole("truncate public.quote_lines");
    expect(r.ok, "TRUNCATE quote_lines debía fallar").toBe(false);
    expect(r.output).toContain("42501");
    expect(await snapshot("quotes", quote)).toEqual(before);
  });

  it("criterio 3: sent → accepted con orden de otro cliente: QUOTE_CLIENT_MISMATCH; del mismo cliente: permitido", async () => {
    const otherOrder = await createOrder(admin); // cliente nuevo, distinto de clientId
    const sameOrder = await createOrder(admin, { client_id: clientId });
    for (const c of [admin, service]) {
      const id = await sentQuote();
      const before = await snapshot("quotes", id);
      const decided_at = new Date().toISOString();
      expectCheck(
        (await c.from("quotes").update({ status: "accepted", decided_at, work_order_id: otherOrder }).eq("id", id)).error,
        "QUOTE_CLIENT_MISMATCH",
      );
      expect(await snapshot("quotes", id)).toEqual(before);
      if (c === service) {
        const ok = await c.from("quotes").update({ status: "accepted", decided_at, work_order_id: sameOrder }).eq("id", id);
        expect(ok.error).toBeNull();
        expect((await snapshot("quotes", id)).row).toMatchObject({ status: "accepted", work_order_id: sameOrder });
      }
    }
  });

  it("criterio 4: draft → sent sin líneas por escritura directa: QUOTE_NO_LINES", async () => {
    for (const c of [admin, service]) {
      const id = await draftQuote();
      expect((await c.from("quote_lines").delete().eq("quote_id", id)).error).toBeNull();
      const before = await snapshot("quotes", id);
      expect(before.lines).toHaveLength(0);
      expectCheck(
        (await c.from("quotes").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", id)).error,
        "QUOTE_NO_LINES",
      );
      expect(await snapshot("quotes", id)).toEqual(before);
    }
  });
});
