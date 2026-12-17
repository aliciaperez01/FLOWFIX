// @vitest-environment node
// Issue #64 · Asignación por turno (SPEC F-OT-2, RN-09; DATABASE §4 `assignable_technicians`,
// `check_assignment`, «Detalles (#64)»). RPC, escrituras directas y Server Action reales sobre
// Supabase local. Cada test usa técnicos propios en una semana lejana (no depende de la hora).
import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { createClientRow, createInactiveTechnician, createOrder, madridToIso, SEED, serviceClient, shiftSlot, signIn } from "./helpers";

const session: { client?: SupabaseClient } = {};
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const { listAssignableTechnicians } = await import("@/lib/work-orders/assignable");

let admin: SupabaseClient;
let service: SupabaseClient;
let clientId: string;

beforeAll(async () => {
  admin = await signIn("admin@flow.local");
  service = serviceClient();
  clientId = await createClientRow(admin);
});

/* Lunes lejano y aleatorio (2050–2099) en formato YYYY-MM-DD. */
function farMonday(): string {
  const base = Date.UTC(2050, 0, 3); // lunes
  return new Date(base + Math.floor(Math.random() * 2500) * 7 * 86_400_000).toISOString().slice(0, 10);
}
const plusDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const at = (day: string, hhmm: string) => madridToIso(`${day}T${hhmm}`);

/* Técnico activo propio con turno de mañana los días ISO indicados (por defecto lun–vie). */
async function newTechnician(weekdays = [1, 2, 3, 4, 5]): Promise<{ id: string; name: string }> {
  const name = `Asig ${randomUUID().slice(0, 8)}`;
  const { data: user, error } = await service.auth.admin.createUser({
    email: `asig-${randomUUID()}@flow.local`, password: `Aa1!${randomUUID()}`, email_confirm: true,
  });
  if (error || !user.user) throw new Error(`crear usuario: ${error?.message}`);
  await admin.from("profiles").insert({ id: user.user.id, full_name: name, role: "technician" }).throwOnError();
  const t = await admin.from("technicians").insert({ profile_id: user.user.id }).select("id").single();
  if (t.error) throw new Error(t.error.message);
  if (weekdays.length) {
    const days = weekdays.map((weekday) => ({ weekday, shift: "morning" }));
    await admin.rpc("set_technician_week", { p_technician_id: t.data.id, p_days: days }).throwOnError();
  }
  return { id: t.data.id, name };
}

const create = (technicianId: string | null, start: string | null, end: string | null, client = admin) =>
  client.rpc("create_work_order", {
    p_client_id: clientId, p_title: `Asig ${randomUUID()}`, p_description: null, p_priority: "medium",
    p_type: "other", p_scheduled_start: start, p_scheduled_end: end, p_technician_id: technicianId,
  });

async function createOk(technicianId: string, start: string, end: string | null): Promise<string> {
  const { data, error } = await create(technicianId, start, end);
  if (error) throw new Error(`crear: ${error.message}`);
  return (data as { id: string }[])[0].id;
}

function expectRule(error: { code?: string; message?: string } | null, prefix: string) {
  expect(error, prefix).not.toBeNull();
  expect(error!.code).toBe("23514");
  expect(error!.message).toContain(prefix);
}

/* Lunes con 4 jornadas completas (lun–jue 07–15 = 32 h) y `fridayHours` el viernes desde las 07:00. */
async function loadWeek(techId: string, monday: string, fridayHours: number): Promise<string[]> {
  const ids: string[] = [];
  for (let d = 0; d < 4; d++) ids.push(await createOk(techId, at(plusDays(monday, d), "07:00"), at(plusDays(monday, d), "15:00")));
  const fri = plusDays(monday, 4);
  ids.push(await createOk(techId, at(fri, "07:00"), at(fri, `${String(7 + fridayHours).padStart(2, "0")}:00`)));
  return ids;
}

describe("Issue #64 · RN-09 en la base de datos", () => {
  it("fuera de turno o sin fecha: RPC, INSERT y UPDATE directos (admin y service_role) se bloquean con SHIFT_OUTSIDE", async () => {
    const tech = await newTechnician();
    const monday = farMonday();
    const sat = plusDays(monday, 5);

    expectRule((await create(tech.id, at(sat, "09:00"), at(sat, "10:00"))).error, "SHIFT_OUTSIDE"); // día sin turno
    expectRule((await create(tech.id, at(monday, "06:00"), at(monday, "08:00"))).error, "SHIFT_OUTSIDE"); // empieza antes
    expectRule((await create(tech.id, at(monday, "14:00"), at(monday, "16:00"))).error, "SHIFT_OUTSIDE"); // acaba después
    expectRule((await create(tech.id, null, null)).error, "SHIFT_OUTSIDE"); // sin fecha
    // Límites exactos del turno: 07:00–15:00 sí.
    const ok = await createOk(tech.id, at(monday, "07:00"), at(monday, "15:00"));

    // INSERT directo (admin vía API, RLS) y service_role (sin RLS): mismo bloqueo por trigger.
    const row = { client_id: clientId, title: "Directa", type: "other", created_by: SEED.adminProfile, status: "assigned", technician_id: tech.id };
    expectRule((await admin.from("work_orders").insert({ ...row, scheduled_start: at(sat, "09:00") })).error, "SHIFT_OUTSIDE");
    expectRule((await service.from("work_orders").insert({ ...row, scheduled_start: null })).error, "SHIFT_OUTSIDE");

    // UPDATE directo: mover la franja fuera de turno, o asignar una pendiente sin fecha / en sábado.
    expectRule((await admin.from("work_orders").update({ scheduled_end: at(monday, "16:00") }).eq("id", ok)).error, "SHIFT_OUTSIDE");
    expectRule((await service.from("work_orders").update({ scheduled_start: at(sat, "08:00"), scheduled_end: at(sat, "09:00") }).eq("id", ok)).error, "SHIFT_OUTSIDE");
    const created = await create(null, at(sat, "09:00"), null);
    expect(created.error).toBeNull();
    const pending = (created.data as { id: string }[])[0].id;
    expectRule((await service.from("work_orders").update({ status: "assigned", technician_id: tech.id }).eq("id", pending)).error, "SHIFT_OUTSIDE");
    expectRule((await admin.rpc("assign_work_order", { p_id: pending, p_technician_id: tech.id })).error, "SHIFT_OUTSIDE");
    const { data: still } = await admin.from("work_orders").select("status, technician_id, scheduled_end").eq("id", pending).single();
    expect(still).toMatchObject({ status: "pending", technician_id: null });
    // update_work_order del admin: nueva franja fuera de turno se rechaza y la orden no cambia.
    const upd = await admin.rpc("update_work_order", {
      p_id: ok, p_title: "x", p_description: null, p_priority: "medium", p_type: "other",
      p_scheduled_start: at(monday, "13:00"), p_scheduled_end: at(monday, "17:00"),
    });
    expectRule(upd.error, "SHIFT_OUTSIDE");
    const { data: same } = await admin.from("work_orders").select("scheduled_end").eq("id", ok).single();
    expect(Date.parse(same!.scheduled_end)).toBe(Date.parse(at(monday, "15:00")));
  });

  it("más de 40 h en la semana ISO: bloqueo con SHIFT_WEEK_HOURS (RPC y UPDATE directo); 40 h justas, sí", async () => {
    const tech = await newTechnician();
    const monday = farMonday();
    const ids = await loadWeek(tech.id, monday, 7); // 39 h
    const fri = plusDays(monday, 4);
    // Ampliar la del viernes a 8 h por UPDATE directo: 40 h exactas (no cuenta dos veces la propia).
    expect((await admin.from("work_orders").update({ scheduled_end: at(fri, "15:00") }).eq("id", ids[4])).error).toBeNull();
    // Una hora más (solapada) → 41 h.
    expectRule((await create(tech.id, at(fri, "07:00"), at(fri, "08:00"))).error, "SHIFT_WEEK_HOURS");
    // Sin fin cuenta 1 h → también 41 h.
    expectRule((await create(tech.id, at(monday, "09:00"), null)).error, "SHIFT_WEEK_HOURS");
    // UPDATE directo que reasigna otra orden de esa semana a este técnico → bloqueado.
    const other = await newTechnician();
    const extra = await createOk(other.id, at(monday, "07:00"), at(monday, "08:00"));
    expectRule((await service.from("work_orders").update({ technician_id: tech.id }).eq("id", extra)).error, "SHIFT_WEEK_HOURS");
    // Canceladas no cuentan: cancelar una jornada libera 8 h.
    await admin.rpc("cancel_work_order", { p_id: ids[0] }).throwOnError();
    expect((await create(tech.id, at(fri, "07:00"), at(fri, "08:00"))).error).toBeNull();
    // La semana siguiente empieza de cero (lunes a domingo).
    expect((await create(tech.id, at(plusDays(monday, 7), "07:00"), at(plusDays(monday, 7), "15:00"))).error).toBeNull();
  });

  it("menos de 2 días libres en la semana (turnos forzados fuera de las reglas de #63): SHIFT_REST_DAYS", async () => {
    const tech = await newTechnician();
    // Un sexto día de turno solo se puede crear saltándose los triggers de #63 (dato corrupto o heredado):
    // la asignación también debe frenarlo (defensa en profundidad).
    const container = execSync('docker ps --filter "name=supabase_db_" --format "{{.Names}}"', { encoding: "utf8" })
      .trim().split(/\r?\n/)[0];
    const sql = `begin; set local session_replication_role = replica; insert into public.technician_shifts (technician_id, weekday, shift) values ('${tech.id}', 6, 'morning'); commit;`;
    execSync(`docker exec ${container} psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "${sql}"`, { stdio: "ignore" });
    const monday = farMonday();
    expectRule((await create(tech.id, at(monday, "09:00"), at(monday, "10:00"))).error, "SHIFT_REST_DAYS");
    expectRule(
      (await service.from("work_orders").insert({
        client_id: clientId, title: "Directa", type: "other", created_by: SEED.adminProfile, status: "assigned",
        technician_id: tech.id, scheduled_start: at(monday, "09:00"), scheduled_end: at(monday, "10:00"),
      })).error,
      "SHIFT_REST_DAYS",
    );
  });

  it("varios días (DATABASE §4): cada día con turno, inicio en el turno del primero y fin en el del último; horas = intersección con turnos", async () => {
    const tech = await newTechnician();
    const monday = farMonday();
    const tue = plusDays(monday, 1);
    const fri = plusDays(monday, 4);
    const nextMon = plusDays(monday, 7);
    // Lun 10:00 → mar 12:00: vale; cuenta 5 h + 5 h = 10 h (la noche no cuenta).
    await createOk(tech.id, at(monday, "10:00"), at(tue, "12:00"));
    const { data } = await admin.rpc("assignable_technicians", { p_start: at(plusDays(monday, 2), "07:00"), p_end: at(plusDays(monday, 2), "08:00") });
    expect((data as { id: string; week_hours: number }[]).find((t) => t.id === tech.id)?.week_hours).toBe(10);
    // Vie → lun siguiente: el sábado y el domingo no tienen turno.
    expectRule((await create(tech.id, at(fri, "10:00"), at(nextMon, "10:00"))).error, "SHIFT_OUTSIDE");
    // Fin fuera del turno del último día / inicio fuera del turno del primero.
    expectRule((await create(tech.id, at(monday, "10:00"), at(tue, "16:00"))).error, "SHIFT_OUTSIDE");
    expectRule((await create(tech.id, at(monday, "06:00"), at(tue, "10:00"))).error, "SHIFT_OUTSIDE");
    // Que cruza dos semanas (dom → lun, técnico de domingo a jueves): cada semana se comprueba por
    // separado; la segunda ya tiene 40 h, así que bloquea aunque la primera esté vacía.
    const tech3 = await newTechnician([7, 1, 2, 3, 4]); // dom–jue
    await loadWeekSundayStart(tech3.id, nextMon);
    const sun = plusDays(monday, 6);
    expectRule((await create(tech3.id, at(sun, "10:00"), at(nextMon, "10:00"))).error, "SHIFT_WEEK_HOURS");
  });

  it("dos asignaciones simultáneas no superan las 40 h (bloqueo FOR UPDATE del técnico)", async () => {
    const tech = await newTechnician();
    const monday = farMonday();
    await loadWeek(tech.id, monday, 7); // 39 h: solo cabe 1 h más
    const fri = plusDays(monday, 4);
    // Tres sesiones de admin distintas (transacciones independientes) a la vez.
    const sessions = await Promise.all([signIn("admin@flow.local"), signIn("admin@flow.local"), signIn("admin@flow.local")]);
    const results = await Promise.all(sessions.map((s) => create(tech.id, at(fri, "14:00"), at(fri, "15:00"), s)));
    expect(results.filter((r) => !r.error)).toHaveLength(1);
    for (const r of results.filter((x) => x.error)) expectRule(r.error, "SHIFT_WEEK_HOURS");
    const { data } = await admin.rpc("assignable_technicians", { p_start: at(plusDays(monday, 5), "07:00"), p_end: null });
    expect((data as { id: string }[]).some((t) => t.id === tech.id)).toBe(false); // sábado: sin turno
    const { data: hours } = await admin.rpc("assignable_technicians", { p_start: at(plusDays(monday, 7), "07:00"), p_end: at(plusDays(monday, 7), "08:00") });
    expect((hours as { id: string }[]).some((t) => t.id === tech.id)).toBe(true); // semana siguiente libre
    const { count } = await admin.from("work_orders").select("id", { count: "exact", head: true })
      .eq("technician_id", tech.id).neq("status", "cancelled");
    expect(count).toBe(6);
  });
});

/* tech3 (dom–jue): carga la semana siguiente a 40 h el lunes–jueves (4 × 8 h) más 8 h el domingo de esa semana. */
async function loadWeekSundayStart(techId: string, nextMon: string) {
  for (const d of [0, 1, 2, 3, 6]) await createOk(techId, at(plusDays(nextMon, d), "07:00"), at(plusDays(nextMon, d), "15:00"));
}

describe("Issue #64 · selector de técnicos (assignable_technicians y Server Action)", () => {
  it("solo los disponibles en la franja; sin fecha, ninguno; el motivo se explica; solo admin", async () => {
    const monday = farMonday();
    const morning = { p_start: at(monday, "09:00"), p_end: at(monday, "10:00") };
    const ids = async (args: Record<string, unknown>) =>
      ((await admin.rpc("assignable_technicians", args)).data as { id: string }[]).map((t) => t.id);

    // Lunes de mañana: técnico 1 (lun–vie mañana) sí; técnico 7 (tarde, libra lunes) no; un técnico sin turno, no.
    const none = await newTechnician([]);
    const list = await ids(morning);
    expect(list).toContain(SEED.tech1);
    expect(list).not.toContain("00000000-0000-4000-b000-000000000007");
    expect(list).not.toContain(none.id);
    // Sábado de mañana: técnico 1 no (libra).
    expect(await ids({ p_start: at(plusDays(monday, 5), "09:00"), p_end: at(plusDays(monday, 5), "10:00") })).not.toContain(SEED.tech1);
    // Sin fecha: lista vacía.
    expect(await ids({ p_start: null, p_end: null })).toEqual([]);
    // Todos los devueltos son asignables de verdad (misma regla que el bloqueo).
    for (const id of list.slice(0, 3)) {
      const p = await admin.rpc("assignment_problem", { p_technician_id: id, ...morning });
      expect(p.data).toBeNull();
    }
    // Inactivo: nunca aparece aunque tenga turno.
    const gone = await newTechnician();
    await admin.rpc("set_technician_active", { p_id: gone.id, p_active: false }).throwOnError();
    expect(await ids(morning)).not.toContain(gone.id);

    // Server Action del formulario (el hook envía siempre los cuatro campos; vacío = sin valor).
    session.client = admin;
    const q = (start: string, end: string, technician_id = "") =>
      ({ scheduled_start: start, scheduled_end: end, exclude_order_id: "", technician_id });
    expect(await listAssignableTechnicians(q("", ""))).toEqual({ status: "no-date" });
    const ok = await listAssignableTechnicians(q(`${monday}T09:00`, `${monday}T10:00`, none.id));
    expect(ok.status).toBe("ok");
    if (ok.status !== "ok") return;
    expect(ok.technicians.map((t) => t.id)).toEqual(list.filter((id) => id !== gone.id));
    expect(ok.unavailable).toBeTruthy(); // motivo para el admin
    expect(ok.unavailable).not.toMatch(/SHIFT_|RN-|SQL|23514/);
    const fine = await listAssignableTechnicians(q(`${monday}T09:00`, `${monday}T10:00`, SEED.tech1));
    expect(fine).toMatchObject({ status: "ok", unavailable: null });

    // Técnico: la acción redirige y la RPC devuelve 42501. Anónimo: sin permiso.
    const tech1 = await signIn("tecnico1@flow.local");
    session.client = tech1;
    await expect(listAssignableTechnicians(q(`${monday}T09:00`, ""))).rejects.toThrow(/REDIRECT/);
    expect((await tech1.rpc("assignable_technicians", morning)).error?.code).toBe("42501");
    const anon = (await import("./helpers")).anonClient();
    expect((await anon.rpc("assignable_technicians", morning)).error).not.toBeNull();
    expect((await anon.rpc("check_assignment", { p_technician_id: SEED.tech1, ...morning, p_exclude_order: null })).error).not.toBeNull();
    session.client = admin;
  });
});

describe("Issue #64 · seed", () => {
  it("ninguna orden del seed con técnico (no cancelada) queda fuera de turno ni de los límites de RN-09", async () => {
    const { data, error } = await admin
      .from("work_orders")
      .select("id, code, technician_id, scheduled_start, scheduled_end, status")
      .gte("id", "00000000-0000-4000-d000-000000000000")
      .lte("id", "00000000-0000-4000-d000-ffffffffffff")
      .not("technician_id", "is", null)
      .neq("status", "cancelled");
    if (error) throw new Error(error.message);
    expect(data.length).toBeGreaterThan(20);
    const bad: string[] = [];
    for (const o of data) {
      const p = await admin.rpc("assignment_problem", {
        p_technician_id: o.technician_id, p_start: o.scheduled_start, p_end: o.scheduled_end, p_exclude_order: o.id,
      });
      if (p.error) throw new Error(p.error.message);
      if (p.data) bad.push(`${o.code} (${o.status}): ${p.data}`);
    }
    expect(bad).toEqual([]);
  });
});

describe("Issue #64 · correcciones", () => {
  it("seed: al menos una completada en la semana en curso (lunes–domingo Madrid) y sin started_at/completed_at futuros", async () => {
    const madridToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
    const isoDow = ((new Date(`${madridToday}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
    const monday = madridToIso(`${plusDays(madridToday, 1 - isoDow)}T00:00`);
    const done = await admin.from("work_orders").select("id")
      .gte("id", "00000000-0000-4000-d000-000000000000").lte("id", "00000000-0000-4000-d000-ffffffffffff")
      .eq("status", "completed").gte("completed_at", monday);
    if (done.error) throw new Error(done.error.message);
    expect(done.data.length).toBeGreaterThanOrEqual(1);
    const now = new Date().toISOString();
    const future = await admin.from("work_orders").select("code, started_at, completed_at")
      .gte("id", "00000000-0000-4000-d000-000000000000").lte("id", "00000000-0000-4000-d000-ffffffffffff")
      .or(`started_at.gt.${now},completed_at.gt.${now}`);
    if (future.error) throw new Error(future.error.message);
    expect(future.data).toEqual([]);
  });

  it("RN-01 antes que RN-09: técnico inactivo (sin turnos o desactivado con turnos) en create y assign", async () => {
    const noShifts = await createInactiveTechnician(admin);
    const withShifts = await newTechnician();
    await admin.rpc("set_technician_active", { p_id: withShifts.id, p_active: false }).throwOnError();
    const monday = farMonday();
    for (const techId of [noShifts, withShifts.id]) {
      expectRule((await create(techId, at(monday, "09:00"), at(monday, "10:00"))).error, "RN-01");
      const orderId = (await create(null, at(monday, "09:00"), at(monday, "10:00"))).data as { id: string }[];
      const r = await admin.rpc("assign_work_order", { p_id: orderId[0].id, p_technician_id: techId });
      expectRule(r.error, "RN-01");
    }
  });

  it("funciones de RN-09: 42501 para un técnico; admin y service_role responden; el técnico inicia y completa su orden", async () => {
    const tech1 = await signIn("tecnico1@flow.local");
    const s = shiftSlot();
    const day = s.localStart.slice(0, 10);
    const monday = plusDays(day, 1 - (((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7) + 1));
    const calls = (c: SupabaseClient) => [
      c.rpc("assignment_problem", { p_technician_id: SEED.tech1, p_start: s.start, p_end: s.end, p_exclude_order: null }),
      c.rpc("technician_week_hours", { p_technician_id: SEED.tech1, p_monday: monday }),
      c.rpc("technician_shift_intervals", { p_technician_id: SEED.tech1, p_from: monday, p_to: plusDays(monday, 6) }),
      c.rpc("check_assignment", { p_technician_id: SEED.tech1, p_start: s.start, p_end: s.end, p_exclude_order: null }),
    ];
    for (const r of await Promise.all(calls(tech1))) expect(r.error?.code).toBe("42501");
    for (const c of [admin, service]) {
      for (const r of await Promise.all(calls(c))) expect(r.error).toBeNull();
    }
    const id = await createOrder(admin, { status: "assigned", technician_id: SEED.tech1, scheduled_start: s.start, scheduled_end: s.end });
    await tech1.from("work_orders").update({ status: "in_progress", started_at: new Date().toISOString() }).eq("id", id).throwOnError();
    await tech1.from("work_orders").update({ status: "completed", completed_at: new Date().toISOString(), resolution_notes: "ok" }).eq("id", id).throwOnError();
    const row = await admin.from("work_orders").select("status").eq("id", id).single();
    expect(row.data?.status).toBe("completed");
  });
});
