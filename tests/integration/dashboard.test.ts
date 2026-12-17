// @vitest-environment node
// Issue #31 · Panel del admin; #51 · Técnicos hoy (ARCHITECTURE §6.4, §4). Consultas reales de
// `getDashboardData` sobre Supabase local; solo se sustituyen las piezas de Next.
// Este archivo corre solo, después del resto (vitest.config.ts, groupOrder), porque
// compara recuentos globales; aun así usa datos propios (semana lejana, técnico propio).
import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";

import { anonClient, createClientRow, createOrder, madridToIso, SEED, serviceClient, shiftSlot, signIn } from "./helpers";

const session: { client?: SupabaseClient } = {};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const { getDashboardData, getDashboardSummary, getTechniciansToday, getEarningsChart, getOrdersByType } = await import("@/lib/dashboard/queries");
const { orderAmounts, weekendSurchargeAmounts } = await import("@/lib/billing/money");
const { loadWorkOrderDetailAction } = await import("@/lib/work-orders/detail-action");
const { zonedTodayKey, startOfWeekKey, zonedMidnightToIso, zonedDateKey, addDaysToKey } = await import(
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
  const password = `Aa1!${randomUUID()}`;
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

/* Semana tipo del técnico: turno de mañana (07:00–15:00) los días ISO indicados (RN-09, #64). */
async function setMornings(id: string, weekdays: number[]) {
  const days = [...new Set(weekdays)].map((weekday) => ({ weekday, shift: "morning" }));
  const { error } = await admin.rpc("set_technician_week", { p_technician_id: id, p_days: days });
  if (error) throw new Error(`semana: ${error.message}`);
}
const isoWeekday = (day: string) => ((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

/*
 * Mueve la franja de una orden ya creada sin pasar por los triggers (session_replication_role =
 * replica): simula un dato anterior a RN-09 que la consulta debe seguir tratando bien (p. ej.
 * una orden que termina justo a las 00:00, imposible de asignar hoy dentro de un turno).
 */
function forceSchedule(id: string, start: string, end: string) {
  const container = execSync('docker ps --filter "name=supabase_db_" --format "{{.Names}}"', { encoding: "utf8" })
    .trim().split(/\r?\n/)[0];
  const sql = `begin; set local session_replication_role = replica; update public.work_orders set scheduled_start = '${start}', scheduled_end = '${end}' where id = '${id}'; commit;`;
  execSync(`docker exec ${container} psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "${sql}"`, { stdio: "ignore" });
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
  it("Semana (#41): órdenes no canceladas por día Madrid, siempre los 7 días lun→dom", async () => {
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
    expect(days.map((d) => d.date)).toEqual([0, 1, 2, 3, 4, 5, 6].map((n) => at(n, "").slice(0, 10)));
    expect(days[6].items).toEqual([]); // domingo vacío también se incluye
    const idsOf = (i: number) => days[i].items.map((o) => o.id);
    expect(idsOf(0)).toContain(ids.monEarly);
    expect(idsOf(2)).toContain(ids.wed);
    expect(idsOf(5)).toContain(ids.sat);
    const all = days.flatMap((d) => d.items.map((o) => o.id));
    expect(all).not.toContain(ids.cancelled);
    expect(all).not.toContain(ids.nextMon);
    expect(days[2].items.find((o) => o.id === ids.wed)).toMatchObject({ priority: "urgent", technician_name: null });

    // Sin órdenes el fin de semana, siguen los 7 días (#41).
    await cancel(ids.sat);
    const after = await getDashboardData(monday, zonedTodayKey());
    expect(after.week.days).toHaveLength(7);
    expect(after.week.days[5].items.map((o) => o.id)).not.toContain(ids.sat);
  });

  it("Pendientes: total = pendientes reales, siguientes (hasta 100; la tarjeta pliega a 6, #64) con urgentes primero y por fecha (sin fecha al final)", async () => {
    // Fechas muy antiguas para que las propias encabecen la cola.
    const urgentLate = await order({ priority: "urgent", scheduled_start: "2000-01-03T10:00:00Z" });
    const urgentEarly = await order({ priority: "urgent", scheduled_start: "2000-01-02T10:00:00Z" });
    const lowEarly = await order({ priority: "low", scheduled_start: "2000-01-01T10:00:00Z" });
    // Una asignada no cuenta como pendiente.
    // (RN-09, #64: con franja dentro de turno, la que da createOrder.)
    await order({ priority: "urgent", status: "assigned", technician_id: SEED.tech1 });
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
    // #64 (ARCHITECTURE §6.4): llegan todas hasta 100 y la tarjeta las pliega a 6 (se comprueba en E2E).
    expect(next).toHaveLength(Math.min(before ?? 0, 100));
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
    if (next.filter((o) => o.priority === "urgent").length < next.length) expect(ids).toContain(lowEarly);
  });

  it("En curso hoy: completadas/total por técnico activo; un técnico desactivado desaparece", async () => {
    const name = `Zz Dash ${randomUUID().slice(0, 6)}`;
    const tech = await createTechnician(name);
    const today = zonedTodayKey();
    const tomorrow = addDaysToKey(today, 1);
    // RN-09 (#64): turno de mañana hoy y mañana; franjas de 1 h dentro del turno (no dependen de la hora actual).
    await setMornings(tech.id, [isoWeekday(today), isoWeekday(tomorrow)]);
    const at = (day: string, hour: number) => ({
      scheduled_start: madridToIso(`${day}T${String(hour).padStart(2, "0")}:00`),
      scheduled_end: madridToIso(`${day}T${String(hour + 1).padStart(2, "0")}:00`),
    });
    await order({ status: "assigned", technician_id: tech.id, ...at(today, 9) });
    await order({ status: "assigned", technician_id: tech.id, ...at(today, 10) });
    await complete(tech.client, await order({ status: "assigned", technician_id: tech.id, ...at(today, 8) }));
    await cancel(await order({ status: "assigned", technician_id: tech.id, ...at(today, 11) }));
    // Mañana no cuenta.
    await order({ status: "assigned", technician_id: tech.id, ...at(tomorrow, 7) });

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

  it("En curso ahora (#41): total real de órdenes en curso, todas (la tarjeta muestra 6 y despliega el resto, F1) con técnico y cliente", async () => {
    const tech = await createTechnician(`Zz Curso ${randomUUID().slice(0, 6)}`);
    await setMornings(tech.id, [1, 2, 3, 4, 5]); // RN-09 (#64)
    const mine: string[] = [];
    for (let i = 0; i < 7; i++) {
      const slot = shiftSlot();
      const id = await order({ status: "assigned", technician_id: tech.id, scheduled_start: slot.start, scheduled_end: slot.end });
      const { error } = await tech.client.from("work_orders").update({ status: "in_progress" }).eq("id", id);
      if (error) throw new Error(error.message);
      mine.push(id);
    }
    onTestFinished(async () => {
      for (const id of mine) await cancel(id);
    });
    const count = async () =>
      (await admin.from("work_orders").select("id", { count: "exact", head: true }).eq("status", "in_progress")).count;
    const before = await count();
    const data = await getDashboardData(startOfWeekKey(zonedTodayKey()), zonedTodayKey());
    expect(await count()).toBe(before);
    expect(data.inProgress.total).toBe(before);
    expect(data.inProgress.total).toBeGreaterThanOrEqual(7);
    expect(data.inProgress.orders).toHaveLength(Math.min(before ?? 0, 100)); // F1: llegan todas para desplegarlas
    for (const id of mine) expect(data.inProgress.orders.map((o) => o.id)).toContain(id);
    for (const o of data.inProgress.orders) {
      expect(o.status).toBe("in_progress");
      expect(o.client_name).toBeTruthy();
    }
    const own = data.inProgress.orders.filter((o) => mine.includes(o.id));
    for (const o of own) expect(o.technician_name).toMatch(/^Zz Curso/);
  });

  it("E4 (#41): getDashboardSummary ya no trae «today»", async () => {
    const summary = await getDashboardSummary(zonedTodayKey());
    expect(summary).not.toHaveProperty("today");
    expect(Object.keys(summary).sort()).toEqual(["inProgress", "pending", "technicians"]); // F2: «Completadas · semana» ya no está en el panel
  });

  it("E3 (#49 F-PAN-1, #66 RN-10): ganancias (base sin IVA + recargo de fin de semana de completadas por completed_at) y completadas por Día/Semana/Mes en Madrid = earnings_series = BD", async () => {
    const today = zonedTodayKey();
    const monday = startOfWeekKey(today);
    // Propia: orden con líneas (2 × 33,33 € al 21 %, base 66,66 €) completada ahora; otra con líneas cancelada no cuenta.
    const { data: svc, error: svcErr } = await admin.rpc("create_service", { p_name: `Dash svc ${randomUUID().slice(0, 8)}`, p_description: null, p_unit_price_cents: 3333, p_vat_rate: 21 });
    if (svcErr) throw new Error(svcErr.message);
    const withLines = async (fields: Record<string, unknown>) => {
      const id = await order(fields);
      const { error } = await admin.rpc("set_work_order_lines", { p_id: id, p_lines: [{ service_id: svc, quantity: 2 }] });
      if (error) throw new Error(error.message);
      return id;
    };
    await complete(await signIn("tecnico1@flow.local"), await withLines({ status: "assigned", technician_id: SEED.tech1 }));
    await cancel(await withLines({}));
    // #66: otra completada ahora, programada el sábado anterior (Madrid): base 6666 + recargo round(6666×25/100) = 1667.
    const weekendId = await withLines({ status: "assigned", technician_id: SEED.tech1 });
    await complete(await signIn("tecnico1@flow.local"), weekendId);
    const saturday = addDaysToKey(monday, -2);
    forceSchedule(weekendId, madridToIso(`${saturday}T10:00`), madridToIso(`${saturday}T12:00`));
    expect(weekendSurchargeAmounts({ base_cents: 6666, vat_cents: 0, total_cents: 6666 }).base_cents).toBe(1667);

    const add = (m: string, n: number) => {
      const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1));
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    };
    const thisMonth = today.slice(0, 7);
    const ranges = {
      day: [0, 1, 2, 3, 4].map((i) => [addDaysToKey(monday, i), addDaysToKey(monday, i + 1)]),
      week: [-7, -6, -5, -4, -3, -2, -1, 0].map((w) => [addDaysToKey(monday, w * 7), addDaysToKey(monday, w * 7 + 7)]),
      month: [-5, -4, -3, -2, -1, 0].map((k) => [`${add(thisMonth, k)}-01`, `${add(thisMonth, k + 1)}-01`]),
    } as const;
    for (const range of ["day", "week", "month"] as const) {
      const buckets = ranges[range];
      const from = zonedMidnightToIso(buckets[0][0]);
      const to = zonedMidnightToIso(buckets[buckets.length - 1][1]);
      // Cálculo independiente desde las tablas (fórmula DATABASE §3, base sin IVA) y la RPC de referencia.
      const direct = async () => {
        const { data: done } = await admin.from("work_orders").select("id, completed_at, scheduled_start").eq("status", "completed").gte("completed_at", from).lt("completed_at", to).limit(10000);
        const ids = (done ?? []).map((o) => o.id);
        const lines: { work_order_id: string; quantity: number; unit_price_cents: number; vat_rate: number }[] = [];
        for (let i = 0; i < ids.length; i += 200) {
          const { data } = await admin.from("work_order_lines").select("work_order_id, quantity, unit_price_cents, vat_rate").in("work_order_id", ids.slice(i, i + 200));
          lines.push(...(data ?? []));
        }
        const linesOf = new Map<string, { quantity: number; unit_price_cents: number; vat_rate: number }[]>();
        for (const l of lines) linesOf.set(l.work_order_id, [...(linesOf.get(l.work_order_id) ?? []), { quantity: Number(l.quantity), unit_price_cents: l.unit_price_cents, vat_rate: Number(l.vat_rate) }]);
        // Base de la orden + recargo de fin de semana (RN-10) según su scheduled_start.
        const baseOf = new Map((done ?? []).map((o) => [o.id, orderAmounts(linesOf.get(o.id) ?? [], o.scheduled_start).total.base_cents]));
        const inBucket = (o: { completed_at: string | null }, [a, b]: readonly string[]) => { const k = zonedDateKey(o.completed_at as string)!; return k >= a && k < b; };
        const { data: rpc, error } = await admin.rpc("earnings_series", { p_from: from, p_to: to, p_bucket: range });
        if (error) throw new Error(error.message);
        return {
          earnings: buckets.map((bk) => (done ?? []).filter((o) => inBucket(o, bk)).reduce((acc, o) => acc + (baseOf.get(o.id) ?? 0), 0)),
          completed: buckets.map((bk) => (done ?? []).filter((o) => inBucket(o, bk)).length),
          rpc: (rpc as { bucket_start: string; earnings_cents: number; completed_count: number }[]).map((r) => [zonedDateKey(r.bucket_start), Number(r.earnings_cents), Number(r.completed_count)]),
        };
      };
      let before = await direct();
      let chart = await getEarningsChart(range, today);
      let after = await direct();
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        before = await direct();
        chart = await getEarningsChart(range, today);
        after = await direct();
      }
      expect(chart.range).toBe(range);
      expect(chart.periods, range).toHaveLength(buckets.length);
      // earnings_series devuelve todos los tramos (también vacíos) con inicio en Madrid.
      expect(after.rpc.map((r) => r[0]), `${range} tramos`).toEqual(buckets.map((bk) => bk[0]));
      expect(chart.periods.map((p) => p.earningsCents), `${range} = earnings_series`).toEqual(after.rpc.map((r) => r[1]));
      expect(chart.periods.map((p) => p.completed), `${range} completadas = earnings_series`).toEqual(after.rpc.map((r) => r[2]));
      expect(chart.periods.map((p) => p.earningsCents), `${range} ganancias = BD (sin IVA)`).toEqual(after.earnings);
      expect(chart.periods.map((p) => p.completed), `${range} completadas = BD`).toEqual(after.completed);
      if (range !== "day") expect(chart.periods.at(-1)!.isCurrent, "el último periodo es el actual").toBe(true);
      // Las propias (6666 c, no 8066 con IVA; y 6666 + 1667 de recargo) entran en el periodo actual.
      const current = chart.periods.find((p) => p.isCurrent);
      if (current) expect(current.earningsCents).toBeGreaterThanOrEqual(6666 + 6666 + 1667);
    }
  });

  it("#53 CA-3: órdenes por tipo = no canceladas del rango de ?chart (mismo que el gráfico de líneas) y cuadran con la BD", async () => {
    const today = zonedTodayKey();
    const monday = startOfWeekKey(today);
    // Propias el lunes: una de cerrajería cuenta; otra cancelada no.
    await order({ scheduled_start: zonedMidnightToIso(monday), type: "locksmith" });
    await cancel(await order({ scheduled_start: zonedMidnightToIso(monday, 1), type: "locksmith" }));
    const bounds = {
      day: [monday, addDaysToKey(monday, 5)],
      week: [addDaysToKey(monday, -49), addDaysToKey(monday, 7)],
    } as const;
    const m = (n: number) => {
      const d = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 + n, 1));
      return d.toISOString().slice(0, 10);
    };
    const ranges = { ...bounds, month: [m(-5), m(1)] } as const;
    for (const range of ["day", "week", "month"] as const) {
      const direct = async () => {
        const { data } = await admin.from("work_orders").select("type")
          .neq("status", "cancelled")
          .gte("scheduled_start", zonedMidnightToIso(ranges[range][0]))
          .lt("scheduled_start", zonedMidnightToIso(ranges[range][1])).limit(10000);
        const c: Record<string, number> = {};
        for (const r of data ?? []) c[r.type] = (c[r.type] ?? 0) + 1;
        return c;
      };
      let before = await direct();
      let byType = await getOrdersByType(range, today);
      let after = await direct();
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        before = await direct();
        byType = await getOrdersByType(range, today);
        after = await direct();
      }
      expect(byType.range).toBe(range);
      const got = Object.fromEntries(byType.slices.filter((s) => s.count > 0).map((s) => [s.type, s.count]));
      expect(got, range).toEqual(after);
      expect(byType.total).toBe(byType.slices.reduce((a, s) => a + s.count, 0));
      expect(byType.slices.find((s) => s.type === "locksmith")!.count).toBeGreaterThanOrEqual(1);
    }
    // Sin sesión de admin: redirige.
    session.client = await signIn("tecnico1@flow.local");
    try {
      await expect(getOrdersByType("day", today)).rejects.toThrow("REDIRECT:/my-orders");
    } finally {
      session.client = admin;
    }
  });

  it("Técnicos hoy (#51): estado En curso / Asignada / Libre y órdenes por solape con el día Madrid", async () => {
    const day = addDaysToKey(`2094-0${1 + Math.floor(Math.random() * 8)}-1${Math.floor(Math.random() * 9)}`, 0);
    const at = (hours: number) => new Date(Date.parse(zonedMidnightToIso(day)) + hours * 3_600_000).toISOString();
    const tag = randomUUID().slice(0, 8);
    const [a, b, c, d] = await Promise.all([
      createTechnician(`Dash A ${tag}`),
      createTechnician(`Dash B ${tag}`),
      createTechnician(`Dash C ${tag}`),
      createTechnician(`Dash D ${tag}`),
    ]);
    // #65 (F-PLAN-3): «en jornada hoy» = con turno ese día. A–D con turno de mañana ese día; E descansa.
    const isoDay = ((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
    const fiveDays = [0, 1, 2, 3, 4].map((n) => ({ weekday: ((isoDay - 1 + n) % 7) + 1, shift: "morning" }));
    const restDays = fiveDays.map((x) => ({ ...x, weekday: (x.weekday % 7) + 1 })).filter((x) => x.weekday !== isoDay);
    // B y D tienen órdenes que empiezan ayer: su semana empieza ayer (RN-09, #64; cada día que abarca, con turno).
    const fromYesterday = [-1, 0, 1, 2, 3].map((n) => ({ weekday: ((isoDay - 1 + n + 7) % 7) + 1, shift: "morning" }));
    const e = await createTechnician(`Dash E ${tag}`);
    for (const [tech, week] of [[a, fiveDays], [b, fromYesterday], [c, fiveDays], [d, fromYesterday], [e, restDays]] as const) {
      const w = await admin.rpc("set_technician_week", { p_technician_id: tech.id, p_days: week });
      if (w.error) throw new Error(`semana: ${w.error.message}`);
    }
    // A: una en curso hoy y otra asignada → «En curso», 2 órdenes.
    const aRun = await order({ status: "assigned", technician_id: a.id, scheduled_start: at(9), scheduled_end: at(10) });
    const aNext = await order({ status: "assigned", technician_id: a.id, scheduled_start: at(12), scheduled_end: at(13) });
    const r = await a.client.from("work_orders").update({ status: "in_progress" }).eq("id", aRun);
    if (r.error) throw new Error(r.error.message);
    // D: una de varios días (ayer 08:00 → mañana 14:00, dentro de turno) ya iniciada que abarca hoy → «En curso».
    const dSpan = await order({ status: "assigned", technician_id: d.id, scheduled_start: at(-16), scheduled_end: at(38) });
    const rd = await d.client.from("work_orders").update({ status: "in_progress" }).eq("id", dSpan);
    if (rd.error) throw new Error(rd.error.message);
    // B: una que viene de ayer y acaba hoy (solape), sin iniciar → «Asignada»; fuera: termina justo a las 00:00, cancelada, mañana.
    const bSpan = await order({ status: "assigned", technician_id: b.id, scheduled_start: at(-14), scheduled_end: at(10) });
    // bEdge: ayer 21:00 → hoy 00:00 no cabe en ningún turno; se crea en turno y se mueve como dato previo a RN-09.
    const bEdge = await order({ status: "assigned", technician_id: b.id, scheduled_start: at(-14), scheduled_end: at(-13) });
    forceSchedule(bEdge, at(-3), at(0));
    const bCancelled = await order({ status: "assigned", technician_id: b.id, scheduled_start: at(11), scheduled_end: at(12) });
    await cancel(bCancelled);
    const bTomorrow = await order({ status: "assigned", technician_id: b.id, scheduled_start: at(32), scheduled_end: at(33) }); // mañana 08:00
    // C: solo una de otro día → «Libre».
    await order({ status: "assigned", technician_id: c.id, scheduled_start: at(57), scheduled_end: at(58) }); // pasado mañana 09:00

    const rows = await getTechniciansToday(day);
    const row = (id: string) => rows.find((t) => t.id === id)!;
    /* «Asignada»: ni en curso ni libre (la etiqueta visible se comprueba en E2E). */
    const isAssigned = (state: string) => state !== "in_progress" && state !== "free";
    expect(row(a.id)).toMatchObject({ name: `Dash A ${tag}`, state: "in_progress" });
    expect(row(a.id).orders.map((o) => o.id).sort()).toEqual([aRun, aNext].sort());
    expect(isAssigned(row(b.id).state), "B: Asignada").toBe(true);
    expect(row(b.id).orders.map((o) => o.id)).toEqual([bSpan]);
    expect(row(b.id).orders.map((o) => o.id)).not.toContain(bEdge);
    expect(row(b.id).orders.map((o) => o.id)).not.toContain(bTomorrow);
    expect(row(d.id)).toMatchObject({ state: "in_progress" });
    expect(row(d.id).orders.map((o) => o.id)).toEqual([dSpan]);
    expect(row(c.id)).toMatchObject({ state: "free", orders: [] });

    // Una fila por técnico activo con turno ese día (#65); sin turno (E) no aparece; un técnico desactivado desaparece.
    expect(rows.map((t) => t.id)).not.toContain(e.id);
    const active = await admin.from("technicians").select("id, profile:profiles!inner(is_active)").eq("is_active", true);
    if (active.error) throw new Error(active.error.message);
    const activeIds = active.data.filter((t) => (t.profile as unknown as { is_active: boolean }).is_active).map((t) => t.id);
    const onShift: string[] = [];
    for (const id of activeIds) {
      const shift = await admin.rpc("technician_shift_on", { p_technician_id: id, p_date: day });
      if (shift.error) throw new Error(shift.error.message);
      if (shift.data) onShift.push(id);
    }
    expect(rows.map((t) => t.id).sort()).toEqual(onShift.sort());
    const off = await admin.rpc("set_technician_active", { p_id: c.id, p_active: false });
    if (off.error) throw new Error(off.error.message);
    expect((await getTechniciansToday(day)).map((t) => t.id)).not.toContain(c.id);
  });

  it("Técnicos hoy (#51): cuadra con el seed para hoy (Madrid)", async () => {
    const today = zonedTodayKey();
    const rows = await getTechniciansToday(today);
    const from = zonedMidnightToIso(today);
    const to = zonedMidnightToIso(today, 1);
    // Referencia independiente: órdenes no canceladas con inicio y fin explícitos que se solapan con hoy.
    const { data, error } = await admin
      .from("work_orders")
      .select("id, status, technician_id, scheduled_start, scheduled_end")
      .neq("status", "cancelled")
      .not("technician_id", "is", null)
      .not("scheduled_end", "is", null)
      .lt("scheduled_start", to)
      .gt("scheduled_end", from);
    if (error) throw new Error(error.message);
    for (const row of rows) {
      const expected = data.filter((o) => o.technician_id === row.id);
      const got = row.orders.map((o) => o.id);
      for (const o of expected) expect(got, `${row.name}: ${o.id}`).toContain(o.id);
      if (row.orders.some((o) => o.status === "in_progress")) expect(row.state, row.name).toBe("in_progress");
      else if (row.orders.length === 0) expect(row.state, row.name).toBe("free");
      else expect(["in_progress", "free"], row.name).not.toContain(row.state);
    }
    // El seed (#63) cubre los 7 días: al menos 5 técnicos con turno cualquier día.
    expect(rows.length).toBeGreaterThanOrEqual(5);
  });

  it("Modal (#41): el admin carga el detalle completo con historial; inexistente → not_found", async () => {
    const id = await order({ scheduled_start: "2093-03-03T10:00:00Z", description: "Desc modal" });
    const res = await loadWorkOrderDetailAction(id);
    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;
    expect(res.order).toMatchObject({ id, description: "Desc modal", status: "pending" });
    expect(res.order.code).toBeTruthy();
    expect(res.order.client_name).toBeTruthy();
    expect(Array.isArray(res.history)).toBe(true);
    expect(res.history.length).toBeGreaterThanOrEqual(1);
    expect((await loadWorkOrderDetailAction(randomUUID())).status).toBe("not_found");
  });

  it("Guard: un técnico no obtiene datos del panel ni del detalle del modal (Server Action)", async () => {
    const id = await order({ scheduled_start: "2093-03-04T10:00:00Z", status: "assigned", technician_id: SEED.tech1 });
    session.client = await signIn("tecnico1@flow.local");
    try {
      await expect(getDashboardData("2026-11-30", "2026-12-03")).rejects.toThrow(/REDIRECT/);
      await expect(getTechniciansToday("2026-12-03")).rejects.toThrow(/REDIRECT/);
      await expect(getEarningsChart("week", "2026-12-03")).rejects.toThrow(/REDIRECT/);
      await expect(getDashboardSummary("2026-12-03")).rejects.toThrow(/REDIRECT/);
      // Aun siendo una orden suya: el detalle del modal es solo para admin.
      await expect(loadWorkOrderDetailAction(id)).rejects.toThrow(/REDIRECT/);
      session.client = anonClient();
      await expect(loadWorkOrderDetailAction(id)).rejects.toThrow(/REDIRECT/);
    } finally {
      session.client = admin;
    }
  });
});
