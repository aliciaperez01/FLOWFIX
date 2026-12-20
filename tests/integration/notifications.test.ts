// @vitest-environment node
// Issue #67 · Avisos dentro de la app (SPEC F-NOT-1; DATABASE notifications, §4 «Avisos», «Detalles (#67)»).
// Trigger, RLS y RPC reales sobre Supabase local, con dos técnicos propios (aislados de otros archivos)
// en franjas de una semana lejana (no depende de la hora).
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { anonClient, createClientRow, madridToIso, serviceClient, signIn } from "./helpers";

const session: { client?: SupabaseClient } = {};
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const { markNotificationsReadAction, openNotificationAction } = await import("@/lib/notifications/actions");
const { listMyNotifications } = await import("@/lib/notifications/queries");

type Tech = { techId: string; profileId: string; client: SupabaseClient };

let admin: SupabaseClient;
let service: SupabaseClient;
let clientId: string;
let a: Tech;
let b: Tech;

/* Lunes lejano y aleatorio; cada orden ocupa la hora siguiente del turno de mañana. */
const monday = new Date(Date.UTC(2060, 0, 5) + Math.floor(Math.random() * 2000) * 7 * 86_400_000)
  .toISOString()
  .slice(0, 10);
let slot = 0;
function nextSlot(): { start: string; end: string } {
  const i = slot++;
  const day = new Date(Date.parse(`${monday}T00:00:00Z`) + (Math.floor(i / 7) % 5) * 86_400_000).toISOString().slice(0, 10);
  const h = 7 + (i % 7);
  const p = (n: number) => String(n).padStart(2, "0");
  return { start: madridToIso(`${day}T${p(h)}:00`), end: madridToIso(`${day}T${p(h + 1)}:00`) };
}

async function newTech(): Promise<Tech> {
  const email = `aviso-${randomUUID()}@flow.local`;
  const password = `Aa1!${randomUUID()}`;
  const { data: user, error } = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !user.user) throw new Error(`crear usuario: ${error?.message}`);
  await admin.from("profiles").insert({ id: user.user.id, full_name: "Técnico avisos", role: "technician" }).throwOnError();
  const t = await admin.from("technicians").insert({ profile_id: user.user.id }).select("id").single();
  if (t.error) throw new Error(t.error.message);
  const days = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, shift: "morning" }));
  await admin.rpc("set_technician_week", { p_technician_id: t.data.id, p_days: days }).throwOnError();
  return { techId: t.data.id, profileId: user.user.id, client: await signIn(email, password) };
}

async function createOrder(technicianId: string | null): Promise<string> {
  const s = nextSlot();
  const { data, error } = await admin.rpc("create_work_order", {
    p_client_id: clientId, p_title: `Aviso ${randomUUID()}`, p_description: null, p_priority: "medium",
    p_type: "other", p_scheduled_start: s.start, p_scheduled_end: s.end,
    p_technician_id: technicianId,
  });
  if (error) throw new Error(`crear: ${error.message}`);
  return (data as { id: string }[])[0].id;
}

async function assign(orderId: string, technicianId: string | null) {
  await admin.rpc("assign_work_order", { p_id: orderId, p_technician_id: technicianId }).throwOnError();
}

/* Avisos de una orden vistos sin RLS (para comprobar a quién se crean). */
async function noticesOf(orderId: string) {
  const { data, error } = await service.from("notifications").select("id, recipient_id, read_at").eq("work_order_id", orderId);
  if (error) throw new Error(error.message);
  return data;
}

async function unread(t: Tech): Promise<number> {
  const { data, error } = await t.client.rpc("unread_notifications_count");
  if (error) throw new Error(error.message);
  return data as number;
}

beforeAll(async () => {
  admin = await signIn("admin@flow.local");
  service = serviceClient();
  clientId = await createClientRow(admin);
  a = await newTech();
  b = await newTech();
});

describe("F-NOT-1 · trigger de avisos", () => {
  it("asignar y reasignar avisan solo al técnico nuevo; desasignar o repetir técnico no", async () => {
    // Alta con técnico → aviso a A.
    const withTech = await createOrder(a.techId);
    expect((await noticesOf(withTech)).map((n) => n.recipient_id)).toEqual([a.profileId]);

    // Alta sin técnico → nada; asignar → aviso a A.
    const order = await createOrder(null);
    expect(await noticesOf(order)).toHaveLength(0);
    await assign(order, a.techId);
    expect((await noticesOf(order)).map((n) => n.recipient_id)).toEqual([a.profileId]);

    // Mismo técnico (UPDATE directo de technician_id con el mismo valor) → nada nuevo.
    await admin.from("work_orders").update({ technician_id: a.techId }).eq("id", order).throwOnError();
    expect(await noticesOf(order)).toHaveLength(1);

    // Reasignar a B → un aviso más, solo para B.
    await assign(order, b.techId);
    const after = await noticesOf(order);
    expect(after).toHaveLength(2);
    expect(after.filter((n) => n.recipient_id === b.profileId)).toHaveLength(1);
    expect(after.filter((n) => n.recipient_id === a.profileId)).toHaveLength(1);

    // Desasignar → nada.
    await assign(order, null);
    expect(await noticesOf(order)).toHaveLength(2);
  });
});

describe("F-NOT-1 · RLS y escrituras", () => {
  it("un técnico no ve ni marca avisos ajenos; INSERT/UPDATE/DELETE directos denegados; anon sin acceso", async () => {
    const order = await createOrder(b.techId);
    const [notice] = await noticesOf(order);

    // A no lo ve.
    const seen = await a.client.from("notifications").select("id").eq("id", notice.id);
    expect(seen.error).toBeNull();
    expect(seen.data).toEqual([]);
    // B sí.
    expect((await b.client.from("notifications").select("id").eq("id", notice.id)).data).toHaveLength(1);

    // A no puede marcarlo vía RPC (se ignora) ni vía Server Action.
    const rpc = await a.client.rpc("mark_notifications_read", { p_ids: [notice.id] });
    expect(rpc.error).toBeNull();
    expect(rpc.data).toBe(0);
    session.client = a.client;
    const fd = new FormData();
    fd.set("id", notice.id);
    await expect(openNotificationAction(fd)).resolves.toBeUndefined(); // sin redirect a la orden ajena
    expect((await noticesOf(order))[0].read_at).toBeNull();

    // Escrituras directas, incluso sobre los propios.
    const ins = await b.client
      .from("notifications")
      .insert({ recipient_id: b.profileId, kind: "work_order_assigned", work_order_id: order });
    expect(ins.error?.code).toBe("42501");
    const upd = await b.client.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", notice.id).select();
    expect(upd.error?.code).toBe("42501");
    const del = await b.client.from("notifications").delete().eq("id", notice.id).select();
    expect(del.error?.code).toBe("42501");
    // Admin tampoco escribe ni ve avisos ajenos.
    expect((await admin.from("notifications").select("id").eq("id", notice.id)).data).toEqual([]);
    expect((await noticesOf(order))[0].read_at).toBeNull();

    // Anónimo: ni tabla ni RPC.
    const anon = anonClient();
    expect((await anon.from("notifications").select("id")).error).not.toBeNull();
    expect((await anon.rpc("unread_notifications_count")).error).not.toBeNull();
    expect((await anon.rpc("mark_notifications_read", {})).error).not.toBeNull();
  });
});

describe("F-NOT-1 · RPC de lectura", () => {
  it("unread_notifications_count y mark_notifications_read (uno y todos)", async () => {
    const t = await newTech();
    expect(await unread(t)).toBe(0);
    const o1 = await createOrder(t.techId);
    const o2 = await createOrder(t.techId);
    const o3 = await createOrder(t.techId);
    expect(await unread(t)).toBe(3);

    // Uno, vía Server Action de abrir: marca y redirige a la orden.
    session.client = t.client;
    const [n1] = await noticesOf(o1);
    const fd = new FormData();
    fd.set("id", n1.id);
    await expect(openNotificationAction(fd)).rejects.toThrow(`REDIRECT:/my-orders/${o1}`);
    expect(await unread(t)).toBe(2);

    // Repetir sobre uno ya leído no cuenta.
    expect((await t.client.rpc("mark_notifications_read", { p_ids: [n1.id] })).data).toBe(0);

    // Id no válido → error sin tocar nada.
    const bad = new FormData();
    bad.set("id", "no-es-un-id");
    expect((await markNotificationsReadAction({ status: "idle", message: null }, bad)).status).toBe("error");
    expect(await unread(t)).toBe(2);

    // Todos: la acción sin id marca los 2 restantes; el de B no se toca.
    const bOrder = await createOrder(b.techId);
    const res = await markNotificationsReadAction({ status: "idle", message: null }, new FormData());
    expect(res.status).toBe("success");
    expect(await unread(t)).toBe(0);
    for (const o of [o2, o3]) expect((await noticesOf(o))[0].read_at).not.toBeNull();
    expect((await noticesOf(bOrder))[0].read_at).toBeNull();
  });

  it("la lista va con los no leídos primero (más recientes antes) y después los últimos leídos; páginas sin repetir", async () => {
    const t = await newTech();
    const orders: string[] = [];
    for (let i = 0; i < 12; i++) orders.push(await createOrder(t.techId));
    const read = async (index: number[]) => {
      const ids = await Promise.all(index.map(async (i) => (await noticesOf(orders[i]))[0].id));
      await t.client.rpc("mark_notifications_read", { p_ids: ids }).throwOnError();
    };
    // Se lee antes el más reciente: entre los leídos manda read_at, no created_at.
    await read([11]);
    await read([0]);
    // Leídos a la vez (mismo read_at): desempata created_at, del más reciente al más antiguo.
    await read([3, 5, 4]);

    session.client = t.client;
    const first = await listMyNotifications(1);
    const second = await listMyNotifications(2);
    expect([first.total, first.pageCount, first.items.length]).toEqual([12, 2, 10]);
    expect([...first.items, ...second.items].map((n) => orders.indexOf(n.work_order_id))).toEqual([
      10, 9, 8, 7, 6, 2, 1, 5, 4, 3, 0, 11,
    ]);
  });

  it("las acciones exigen rol técnico (el admin es rechazado)", async () => {
    session.client = admin;
    await expect(markNotificationsReadAction({ status: "idle", message: null }, new FormData())).rejects.toThrow(/REDIRECT/);
  });
});
