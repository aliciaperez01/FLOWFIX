// @vitest-environment node
// Issue #15 · Clientes (SPEC F-CLI-1, F-CLI-2, RN-05, RN-06). Se ejecutan las Server Actions y la
// consulta reales con el guard real (`requireRole`) sobre sesiones reales de Supabase local.
// Solo se sustituyen las piezas de Next que exigen una petición (cookies, redirect, revalidate).
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { signIn } from "./helpers";

const session: { client?: SupabaseClient } = {};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const { createClientAction, updateClientAction, setClientActiveAction } = await import(
  "@/lib/clients/actions"
);
const { listClients } = await import("@/lib/clients/queries");

const idle = { status: "idle" as const, message: null, fieldErrors: {}, values: {} };

let admin: SupabaseClient;
let tech: SupabaseClient;

beforeAll(async () => {
  admin = await signIn("admin@flow.local");
  tech = await signIn("tecnico1@flow.local");
});

const uid = () => randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

function as(client: SupabaseClient) {
  session.client = client;
}

async function createAsAdmin(name: string, extra: Record<string, string> = {}) {
  as(admin);
  const res = await createClientAction(idle, form({ name, tax_id: "", contact_name: "", email: "", phone: "", address: "", ...extra }));
  expect(res.status, res.message ?? "").toBe("success");
  const { data } = await admin.from("clients").select("*").eq("name", name).single();
  return data!;
}

async function lastLog(entityId: string) {
  const { data } = await admin
    .from("activity_logs")
    .select("action, entity_type")
    .eq("entity_id", entityId)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  return data;
}

describe("Issue #15 · clientes", () => {
  it("F-CLI-1: búsqueda por nombre/CIF/email y filtro de estado; comas y comillas no rompen el or()", async () => {
    const id = uid();
    const c = await createAsAdmin(`Busca ${id}, "SL"`, { tax_id: `T${id}`, email: `b${id.toLowerCase()}@test.local` });
    as(admin);
    const ids = async (q: string, status: "active" | "inactive" | "all" = "active") =>
      (await listClients({ q, status })).map((r) => r.id);

    expect(await ids(`Busca ${id}`)).toEqual([c.id]);
    expect(await ids(`t${id.toLowerCase()}`)).toEqual([c.id]);
    expect(await ids(`b${id.toLowerCase()}@test`)).toEqual([c.id]);
    // Términos hostiles para la sintaxis de PostgREST: no deben lanzar ni filtrar de más.
    for (const q of [`${id}, "SL"`, `${id}),name.ilike.*`, `${id}\\"`, `,`, `"`]) {
      await expect(listClients({ q, status: "all" }), q).resolves.toBeInstanceOf(Array);
    }
    // Inyección de una condición extra en el or(): no amplía el resultado a otros clientes.
    expect(await ids(`${id}),name.ilike.*`, "all")).toEqual([]);

    as(admin);
    await setClientActiveAction({ status: "idle", message: null }, form({ id: c.id, active: "false" }));
    expect(await ids(id, "active")).toEqual([]);
    expect(await ids(id, "inactive")).toEqual([c.id]);
    expect(await ids(id, "all")).toEqual([c.id]);
  });

  it("F-CLI-1: alta registrada en actividad; CIF/NIF duplicado da error legible y no inserta", async () => {
    const id = uid();
    const c = await createAsAdmin(`Alta ${id}`, { tax_id: `d${id}` });
    expect(c.tax_id).toBe(`D${id}`);
    expect(await lastLog(c.id)).toEqual({ action: "create", entity_type: "client" });

    as(admin);
    const dup = await createClientAction(idle, form({ name: `Alta dup ${id}`, tax_id: `D${id}`, contact_name: "", email: "", phone: "", address: "" }));
    expect(dup.status).toBe("error");
    expect(dup.fieldErrors.tax_id).toMatch(/Ya existe un cliente con este CIF\/NIF/);
    expect(dup.values.name).toBe(`Alta dup ${id}`);
    const { count } = await admin.from("clients").select("id", { count: "exact", head: true }).eq("tax_id", `D${id}`);
    expect(count).toBe(1);

    // También al editar otro cliente con ese CIF/NIF.
    const other = await createAsAdmin(`Alta otro ${id}`);
    as(admin);
    const dupEdit = await updateClientAction(idle, form({ id: other.id, name: other.name, tax_id: `D${id}`, contact_name: "", email: "", phone: "", address: "" }));
    expect(dupEdit.fieldErrors.tax_id).toMatch(/Ya existe un cliente con este CIF\/NIF/);

    // Validación en servidor (nombre vacío, email inválido) sin tocar la BD.
    const invalid = await createClientAction(idle, form({ name: "  ", tax_id: "", contact_name: "", email: "no-es-email", phone: "", address: "" }));
    expect(invalid.status).toBe("error");
    expect(Object.keys(invalid.fieldErrors).sort()).toEqual(["email", "name"]);
  });

  it("F-CLI-1: la edición persiste y se registra", async () => {
    const id = uid();
    const c = await createAsAdmin(`Edita ${id}`);
    as(admin);
    const res = await updateClientAction(idle, form({ id: c.id, name: `Editado ${id}`, tax_id: "", contact_name: "Ana", email: "ana@test.local", phone: "600", address: "C/ X" }));
    expect(res.status, res.message ?? "").toBe("success");
    const { data } = await admin.from("clients").select("name, contact_name, email, phone, address").eq("id", c.id).single();
    expect(data).toEqual({ name: `Editado ${id}`, contact_name: "Ana", email: "ana@test.local", phone: "600", address: "C/ X" });
    expect(await lastLog(c.id)).toEqual({ action: "update", entity_type: "client" });
  });

  it("F-CLI-2 / RN-06: desactivar y reactivar solo cambia is_active; DELETE no borra filas", async () => {
    const c = await createAsAdmin(`Baja ${uid()}`);
    as(admin);
    const off = await setClientActiveAction({ status: "idle", message: null }, form({ id: c.id, active: "false" }));
    expect(off.status).toBe("success");
    expect(await lastLog(c.id)).toEqual({ action: "deactivate", entity_type: "client" });
    const on = await setClientActiveAction({ status: "idle", message: null }, form({ id: c.id, active: "true" }));
    expect(on.status).toBe("success");
    const { data } = await admin.from("clients").select("is_active").eq("id", c.id).single();
    expect(data?.is_active).toBe(true);

    // Borrado físico por API: ni el admin borra filas (sin política DELETE).
    const del = await admin.from("clients").delete().eq("id", c.id).select("id");
    expect(del.data ?? []).toEqual([]);
    const { count } = await admin.from("clients").select("id", { count: "exact", head: true }).eq("id", c.id);
    expect(count).toBe(1);
  });

  it("RN-05: un técnico que llama directamente a las Server Actions o a la consulta es redirigido y no cambia nada", async () => {
    const c = await createAsAdmin(`Tecnico ${uid()}`);
    as(tech);
    const base = { name: "Hackeado", tax_id: "", contact_name: "", email: "", phone: "", address: "" };
    await expect(createClientAction(idle, form({ ...base, name: `Tec alta ${uid()}` }))).rejects.toThrow("REDIRECT:/my-orders");
    await expect(updateClientAction(idle, form({ ...base, id: c.id }))).rejects.toThrow("REDIRECT:/my-orders");
    await expect(setClientActiveAction({ status: "idle", message: null }, form({ id: c.id, active: "false" }))).rejects.toThrow("REDIRECT:/my-orders");
    await expect(listClients({ q: "", status: "all" })).rejects.toThrow("REDIRECT:/my-orders");

    // Sin sesión: a /login.
    const { anonClient } = await import("./helpers");
    as(anonClient());
    await expect(setClientActiveAction({ status: "idle", message: null }, form({ id: c.id, active: "false" }))).rejects.toThrow("REDIRECT:/login");

    const { data } = await admin.from("clients").select("name, is_active").eq("id", c.id).single();
    expect(data).toEqual({ name: c.name, is_active: true });

    // Segunda barrera (RLS): el técnico tampoco escribe por API.
    const ins = await tech.from("clients").insert({ name: `Tec RLS ${uid()}` });
    expect(ins.error).not.toBeNull();
    const upd = await tech.from("clients").update({ name: "Hackeado" }).eq("id", c.id).select("id");
    expect(upd.data ?? []).toEqual([]);
  });
});
