// @vitest-environment node
// Issue #63 · Turnos de técnicos (SPEC F-TEC-3/4, RN-09; DATABASE technician_shifts, shift_exceptions).
// Cada caso usa un técnico nuevo (el seed solo se lee). Fechas futuras en días ISO, Europe/Madrid.
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

import { anonClient, createInactiveTechnician, createOrder, SEED, serviceClient, signIn } from "./helpers";

let admin: SupabaseClient;
let tech1: SupabaseClient;
let service: SupabaseClient;

type Day = { weekday: number; shift: "morning" | "afternoon" };
const MON_FRI: Day[] = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, shift: "morning" }));

function expectRule(error: PostgrestError | null, prefix: string) {
  expect(error, `se esperaba ${prefix}`).not.toBeNull();
  expect(error!.code).toBe("23514");
  expect(error!.message).toContain(prefix);
}

/* Lunes (YYYY-MM-DD) de la semana ISO dentro de `weeks` semanas (Europe/Madrid). */
function futureMonday(weeks = 3): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + weeks * 7);
  const iso = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - (iso - 1));
  return d.toISOString().slice(0, 10);
}
const plus = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

async function newTechnician(week: Day[] = MON_FRI): Promise<string> {
  const id = await createInactiveTechnician(admin);
  await service.from("technicians").update({ is_active: true }).eq("id", id).throwOnError();
  if (week.length) {
    const { error } = await admin.rpc("set_technician_week", { p_technician_id: id, p_days: week });
    if (error) throw new Error(`semana: ${error.message}`);
  }
  return id;
}

const addException = (techId: string, date: string, kind: "off" | "extra", shift: string | null = null, reason: string | null = null) =>
  admin.rpc("add_shift_exception", { p_technician_id: techId, p_date: date, p_kind: kind, p_shift: shift, p_reason: reason });

/* Orden asignada al técnico el día `date` de 10:00 a 12:00 UTC (mismo día en Madrid todo el año). */
const assignedOrder = (techId: string, date: string) =>
  createOrder(admin, {
    status: "assigned", technician_id: techId,
    scheduled_start: `${date}T10:00:00Z`, scheduled_end: `${date}T12:00:00Z`,
  });

async function logCount(techId: string): Promise<number> {
  const { count } = await service.from("activity_logs").select("id", { count: "exact", head: true }).eq("entity_id", techId);
  return count ?? 0;
}

beforeAll(async () => {
  admin = await signIn("admin@flow.local");
  tech1 = await signIn("tecnico1@flow.local");
  service = serviceClient();
});

describe("CA-1 · reglas de BD (RN-09)", () => {
  it("rechaza > 5 días, extra en día con turno, extra que deja < 2 libres y libre con órdenes", async () => {
    const tech = await newTechnician();
    const six = [...MON_FRI, { weekday: 6, shift: "afternoon" }];
    expectRule((await admin.rpc("set_technician_week", { p_technician_id: tech, p_days: six })).error, "SHIFT_MAX_DAYS");
    // Escritura directa con service_role (sin RLS): el trigger también lo impide.
    expectRule((await service.from("technician_shifts").insert({ technician_id: tech, weekday: 6, shift: "morning" })).error, "SHIFT_MAX_DAYS");

    const monday = futureMonday();
    expectRule((await addException(tech, monday, "extra", "morning")).error, "SHIFT_EXTRA_ON_SHIFT_DAY");
    expectRule((await addException(tech, plus(monday, 5), "extra", "morning")).error, "SHIFT_REST_DAYS");

    await assignedOrder(tech, plus(monday, 1));
    expectRule((await addException(tech, plus(monday, 1), "off", null, "Vacaciones")).error, "SHIFT_OFF_HAS_ORDERS");
    // Sin órdenes, el libre sí entra.
    expect((await addException(tech, plus(monday, 2), "off", null, "Vacaciones")).error).toBeNull();
  });

  it("pasar a Libre en la semana tipo un día con órdenes futuras se rechaza y no cambia nada", async () => {
    const tech = await newTechnician();
    await assignedOrder(tech, plus(futureMonday(), 0)); // lunes
    const tueFri = MON_FRI.filter((d) => d.weekday !== 1);
    expectRule((await admin.rpc("set_technician_week", { p_technician_id: tech, p_days: tueFri })).error, "SHIFT_OFF_HAS_ORDERS");
    const { data } = await service.from("technician_shifts").select("weekday").eq("technician_id", tech);
    expect(data!.map((r) => r.weekday).sort()).toEqual([1, 2, 3, 4, 5]);
    // Quitar otro día sin órdenes sí se permite.
    const monThu = MON_FRI.filter((d) => d.weekday !== 5);
    expect((await admin.rpc("set_technician_week", { p_technician_id: tech, p_days: monThu })).error).toBeNull();
  });

  it("una excepción no se edita y quitar un libre que deja < 2 libres se rechaza", async () => {
    const tech = await newTechnician();
    const monday = futureMonday();
    const off = await addException(tech, plus(monday, 2), "off", null, "Permiso"); // miércoles: 3 libres
    expect(off.error).toBeNull();
    expect((await addException(tech, plus(monday, 5), "extra", "afternoon")).error).toBeNull(); // sábado: 2 libres

    const lockedService = await service.from("shift_exceptions").update({ reason: "Otro" }).eq("id", off.data);
    expectRule(lockedService.error, "SHIFT_EXCEPTION_LOCKED");
    const lockedAdmin = await admin.from("shift_exceptions").update({ reason: "Otro" }).eq("id", off.data).select("id");
    expect(lockedAdmin.error?.code ?? (lockedAdmin.data?.length === 0 ? "sin filas" : null)).toBeTruthy();

    expectRule((await admin.rpc("remove_shift_exception", { p_id: off.data })).error, "SHIFT_REST_DAYS");
    const { count } = await service.from("shift_exceptions").select("id", { count: "exact", head: true }).eq("id", off.data);
    expect(count).toBe(1);
  });
});

describe("CA-2 · RLS y permisos", () => {
  it("técnico lee solo lo suyo y recibe 42501 en las RPC; anon sin acceso", async () => {
    const own = await tech1.from("technician_shifts").select("technician_id");
    expect(own.error).toBeNull();
    expect(own.data!.length).toBeGreaterThan(0);
    expect(own.data!.every((r) => r.technician_id === SEED.tech1)).toBe(true);
    const ex = await tech1.from("shift_exceptions").select("technician_id");
    expect(ex.error).toBeNull();
    expect(ex.data!.every((r) => r.technician_id === SEED.tech1)).toBe(true);
    // El seed tiene excepciones de otros técnicos: el técnico no las ve.
    const { count: seedEx } = await service.from("shift_exceptions").select("id", { count: "exact", head: true }).neq("technician_id", SEED.tech1);
    expect(seedEx).toBeGreaterThan(0);

    const monday = futureMonday();
    for (const res of [
      await tech1.rpc("set_technician_week", { p_technician_id: SEED.tech1, p_days: MON_FRI }),
      await tech1.rpc("add_shift_exception", { p_technician_id: SEED.tech1, p_date: monday, p_kind: "off", p_shift: null, p_reason: "x" }),
      await tech1.rpc("remove_shift_exception", { p_id: SEED.tech1 }),
    ]) expect(res.error?.code).toBe("42501");
    expect((await tech1.from("technician_shifts").insert({ technician_id: SEED.tech1, weekday: 6, shift: "morning" })).error?.code).toBe("42501");
    expect((await tech1.from("technician_shifts").delete().eq("technician_id", SEED.tech1).select("id")).data ?? []).toHaveLength(0);

    const anon = anonClient();
    for (const table of ["technician_shifts", "shift_exceptions"]) {
      const { data, error } = await anon.from(table).select("id");
      expect(error !== null || (data ?? []).length === 0).toBe(true);
    }
    expect((await anon.rpc("set_technician_week", { p_technician_id: SEED.tech1, p_days: [] })).error).not.toBeNull();
  });
});

describe("CA-3 · activity_logs en la misma transacción, sin motivo", () => {
  it("registra semana y excepciones sin el motivo; si la RPC falla no queda registro", async () => {
    const tech = await newTechnician([]);
    const before = await logCount(tech);
    expect((await admin.rpc("set_technician_week", { p_technician_id: tech, p_days: MON_FRI })).error).toBeNull();
    const reason = "Baja médica confidencial";
    const add = await addException(tech, plus(futureMonday(), 2), "off", null, reason);
    expect(add.error).toBeNull();
    expect((await admin.rpc("remove_shift_exception", { p_id: add.data })).error).toBeNull();
    expect(await logCount(tech)).toBe(before + 3);

    const { data: logs } = await service.from("activity_logs").select("action, details").eq("entity_id", tech);
    expect(JSON.stringify(logs)).not.toContain(reason);
    expect(logs!.some((l) => Array.isArray((l.details as { shifts?: unknown }).shifts))).toBe(true);

    // Fallo (SHIFT_MAX_DAYS): ni cambia la semana ni se registra nada.
    const seven = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, shift: "morning" }));
    expectRule((await admin.rpc("set_technician_week", { p_technician_id: tech, p_days: seven })).error, "SHIFT_MAX_DAYS");
    expect(await logCount(tech)).toBe(before + 3);
  });
});

describe("CA-6 · seed", () => {
  it("12 técnicos y al menos uno por franja (mañana y tarde) los 7 días", async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `00000000-0000-4000-b000-${String(i + 1).padStart(12, "0")}`);
    const { count } = await service.from("technicians").select("id", { count: "exact", head: true }).in("id", ids);
    expect(count).toBe(12);
    const { data } = await service.from("technician_shifts").select("weekday, shift").in("technician_id", ids);
    for (let weekday = 1; weekday <= 7; weekday++) {
      for (const shift of ["morning", "afternoon"]) {
        expect(data!.some((r) => r.weekday === weekday && r.shift === shift), `${weekday} ${shift}`).toBe(true);
      }
    }
  });
});
