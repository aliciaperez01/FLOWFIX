// @vitest-environment node
// Issue #31 · Panel del admin (ARCHITECTURE §6.4, §4). Consultas reales de
// `getDashboardData` sobre Supabase local; solo se sustituyen las piezas de Next.
// Este archivo corre solo, después del resto (vitest.config.ts, groupOrder), porque
// compara recuentos globales; aun así usa datos propios (semana lejana, técnico propio).
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";

import { createClientRow, createOrder, SEED, serviceClient, signIn } from "./helpers";

const session: { client?: SupabaseClient } = {};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const { getDashboardData } = await import("@/lib/dashboard/queries");
const { zonedTodayKey, startOfWeekKey, zonedMidnightToIso, zonedDateKey } = await import(
  "@/lib/work-orders/dates"
);

let admin: SupabaseClient;
let clientId: string;

beforeAll(async () => {
  admin = await signIn("admin@flow.local");
  clientId = await createClientRow(admin);
  session.client = admin;
});

/* Técnico activo propio (usuario de auth vía service role; perfil y ficha vía admin). */
async function createTechnician(name: string): Promise<{ id: string; client: SupabaseClient }> {
  const email = `dash-${randomUUID()}@flow.local`;
  const password = randomUUID();
  const { data: user, error } = await serviceClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !user.user) throw new Error(`crear usuario: ${error?.message}`);
  const p = await admin.from("profiles").insert({ id: user.user.id, full_name: name, role: "technician" });
  if (p.error) throw new Error(p.error.message);
  const t = await admin.from("technicians").insert({ profile_id: user.user.id }).select("id").single();
  if (t.error) throw new Error(t.error.message);
  return { id: t.data.id, client: await signIn(email, password) };
}

const cancel = async (id: string) => {
  const { error } = await admin.rpc("cancel_work_order", { p_id: id });
  if (error) throw new Error(`cancelar: ${error.message}`);
};
/* El técnico inicia y completa (la BD fija started_at/completed_at = now()). */
const complete = async (tech: SupabaseClient, id: string) => {
  for (const status of ["in_progress", "completed"]) {
    const { error } = await tech.from("work_orders").update({ status, ...(status === "completed" ? { resolution_notes: "Hecho" } : {}) }).eq("id", id);
    if (error) throw new Error(`${status}: ${error.message}`);
  }
};

const order = (fields: Record<string, unknown>) =>
  createOrder(admin, { client_id: clientId, title: `Dash ${randomUUID()}`, ...fields });

describe("Issue #31 · getDashboardData", () => {
  it("Semana: órdenes no canceladas por día Madrid, lun–vie siempre y sáb/dom solo con órdenes", async () => {
    // Semana lejana y aleatoria de 2091 para no chocar con otros tests.
    const monday = startOfWeekKey(`2091-0${1 + Math.floor(Math.random() * 9)}-1${Math.floor(Math.random() * 9)}`);
    const at = (dayOffset: number, isoTime: string) => {
      const d = new Date(`${monday}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + dayOffset);
      return `${d.toISOString().slice(0, 10)}T${isoTime}`;
    };
    const mondayEarly = zonedMidnightToIso(monday); // 00:00 Madrid del lunes = domingo en UTC
    const ids = {
      monEarly: await order({ scheduled_start: mondayEarly }),
      wed: await order({ scheduled_start: at(2, "10:00:00Z"), priority: "urgent" }),
      cancelled: await order({ scheduled_start: at(3, "10:00:00Z") }),
      sat: await order({ scheduled_start: at(5, "09:00:00Z") }),
      nextMon: await order({ scheduled_start: zonedMidnightToIso(monday, 7) }),
    };

    await cancel(ids.cancelled);
    const data = await getDashboardData(monday, zonedTodayKey());
    const days = data.week.days;
    expect(days.map((d) => d.date)).toEqual([0, 1, 2, 3, 4, 5].map((n) => at(n, "").slice(0, 10)));
    const idsOf = (i: number) => days[i].items.map((o) => o.id);
    expect(idsOf(0)).toContain(ids.monEarly);
    expect(idsOf(2)).toContain(ids.wed);
    expect(idsOf(5)).toContain(ids.sat);
    const all = days.flatMap((d) => d.items.map((o) => o.id));
    expect(all).not.toContain(ids.cancelled);
    expect(all).not.toContain(ids.nextMon);
    expect(days[2].items.find((o) => o.id === ids.wed)).toMatchObject({ priority: "urgent", technician_name: null });

    // Sin el sábado, la semana vuelve a ser lun–vie.
    await cancel(ids.sat);
    const after = await getDashboardData(monday, zonedTodayKey());
    expect(after.week.days).toHaveLength(5);
  });

  it("Pendientes: total = pendientes reales, 5 siguientes con urgentes primero y por fecha (sin fecha al final)", async () => {
    // Fechas muy antiguas para que las propias encabecen la cola.
    const urgentLate = await order({ priority: "urgent", scheduled_start: "2000-01-03T10:00:00Z" });
    const urgentEarly = await order({ priority: "urgent", scheduled_start: "2000-01-02T10:00:00Z" });
    const lowEarly = await order({ priority: "low", scheduled_start: "2000-01-01T10:00:00Z" });
    // Una asignada no cuenta como pendiente.
    await order({ priority: "urgent", scheduled_start: "2000-01-01T09:00:00Z", status: "assigned", technician_id: SEED.tech1 });
    // Se cancelan al final para no encabezar la cola en la siguiente ejecución sin db reset.
    onTestFinished(async () => {
      for (const id of [urgentLate, urgentEarly, lowEarly]) await cancel(id);
    });

    const count = async () =>
      (await admin.from("work_orders").select("id", { count: "exact", head: true }).eq("status", "pending")).count;
    let before: number | null = null;
    let after: number | null = -1;
    let data!: Awaited<ReturnType<typeof getDashboardData>>;
    for (let i = 0; i < 3 && before !== after; i++) {
      before = await count();
      data = await getDashboardData(startOfWeekKey(zonedTodayKey()), zonedTodayKey());
      after = await count();
    }
    expect(before).toBe(after);
    expect(data.pending.total).toBe(before);

    const next = data.pending.next;
    expect(next).toHaveLength(5);
    // Las urgentes ordenadas por fecha van primero; antes que cualquier no urgente.
    const ids = next.map((o) => o.id);
    expect(ids.indexOf(urgentEarly)).toBeLessThan(ids.indexOf(urgentLate));
    expect(ids.indexOf(urgentLate)).toBeGreaterThanOrEqual(0);
    const firstNonUrgent = next.findIndex((o) => o.priority !== "urgent");
    if (firstNonUrgent >= 0) expect(next.slice(firstNonUrgent).every((o) => o.priority !== "urgent")).toBe(true);
    for (const o of next) expect(o.status).toBe("pending");
    // Dentro de cada grupo, por fecha y sin fecha al final.
    const keyOf = (o: { scheduled_start: string | null }) => o.scheduled_start ?? "9999";
    const urgents = next.filter((o) => o.priority === "urgent").map(keyOf);
    expect(urgents).toEqual([...urgents].sort());
    // lowEarly solo entra si hay hueco tras las urgentes.
    if (next.filter((o) => o.priority === "urgent").length < 5) expect(ids).toContain(lowEarly);
  });

  it("En curso hoy: completadas/total por técnico activo; un técnico desactivado desaparece", async () => {
    const name = `Zz Dash ${randomUUID().slice(0, 6)}`;
    const tech = await createTechnician(name);
    const today = zonedTodayKey();
    const startOfToday = zonedMidnightToIso(today);
    // Instantes de hoy en Madrid y no futuros: entre la medianoche y ahora.
    const nowMs = Date.now();
    const todayAt = (frac: number) =>
      new Date(Date.parse(startOfToday) + (nowMs - Date.parse(startOfToday)) * frac).toISOString();
    await order({ status: "assigned", technician_id: tech.id, scheduled_start: todayAt(0.5) });
    await order({ status: "assigned", technician_id: tech.id, scheduled_start: todayAt(0.6) });
    await complete(tech.client, await order({ status: "assigned", technician_id: tech.id, scheduled_start: todayAt(0.2) }));
    await cancel(await order({ status: "assigned", technician_id: tech.id, scheduled_start: todayAt(0.7) }));
    // Mañana no cuenta.
    await order({ status: "assigned", technician_id: tech.id, scheduled_start: zonedMidnightToIso(today, 1) });

    const data = await getDashboardData(startOfWeekKey(today), today);
    expect(data.today.find((l) => l.id === tech.id)).toEqual({ id: tech.id, name, completed: 1, total: 3 });
    expect(data.technicians.map((t) => t.id)).toContain(tech.id);

    const off = await admin.from("technicians").update({ is_active: false }).eq("id", tech.id);
    expect(off.error).toBeNull();
    const after = await getDashboardData(startOfWeekKey(today), today);
    expect(after.today.find((l) => l.id === tech.id)).toBeUndefined();
    expect(after.technicians.map((t) => t.id)).not.toContain(tech.id);
  });

  it("Completadas de la semana: por día según completed_at en la semana actual (lun→dom)", async () => {
    const today = zonedTodayKey();
    const monday = startOfWeekKey(today);
    const from = zonedMidnightToIso(monday);
    const to = zonedMidnightToIso(monday, 7);
    const direct = async () => {
      const { data } = await admin
        .from("work_orders")
        .select("completed_at")
        .eq("status", "completed")
        .gte("completed_at", from)
        .lt("completed_at", to);
      const map = new Map<string, number>();
      for (const r of data ?? []) {
        const k = zonedDateKey(r.completed_at as string)!;
        map.set(k, (map.get(k) ?? 0) + 1);
      }
      return map;
    };
    await complete(await signIn("tecnico1@flow.local"), await order({ status: "assigned", technician_id: SEED.tech1 }));

    let before = await direct();
    let data = await getDashboardData(monday, today);
    let after = await direct();
    if (JSON.stringify([...before]) !== JSON.stringify([...after])) {
      before = await direct();
      data = await getDashboardData(monday, today);
      after = await direct();
    }
    expect(data.completed.days.map((d) => d.date)).toHaveLength(7);
    expect(data.completed.days[0].date).toBe(monday);
    for (const d of data.completed.days) {
      expect(d.count, d.date).toBe(after.get(d.date) ?? 0);
      expect(d.isToday).toBe(d.date === today);
    }
    expect(data.completed.total).toBe([...after.values()].reduce((a, b) => a + b, 0));
    expect(data.completed.days.find((d) => d.date === today)!.count).toBeGreaterThanOrEqual(1);
  });

  it("Guard: un técnico no obtiene datos del panel", async () => {
    session.client = await signIn("tecnico1@flow.local");
    await expect(getDashboardData("2026-11-30", "2026-12-03")).rejects.toThrow(/REDIRECT/);
    session.client = admin;
  });
});
