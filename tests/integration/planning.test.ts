// @vitest-environment node
// Issue #32 · Planificación (ARCHITECTURE §6.4, §4). `getPlanningSource` real sobre
// Supabase local; solo se sustituyen las piezas de Next. Datos propios en un año
// lejano y aleatorio, con técnicos propios: no se cuentan filas globales.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { createClientRow, createOrder, serviceClient, signIn } from "./helpers";

const session: { client?: SupabaseClient } = {};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const { getPlanningSource } = await import("@/lib/planning/queries");
const { startOfWeekKey, zonedLocalToIso, addDaysToKey } = await import("@/lib/work-orders/dates");

let admin: SupabaseClient;
let clientId: string;

beforeAll(async () => {
  admin = await signIn("admin@flow.local");
  clientId = await createClientRow(admin);
  session.client = admin;
});

async function createTechnician(name: string): Promise<string> {
  const { data: user, error } = await serviceClient().auth.admin.createUser({
    email: `plan-${randomUUID()}@flow.local`,
    password: `Aa1!${randomUUID()}`,
    email_confirm: true,
  });
  if (error || !user.user) throw new Error(`crear usuario: ${error?.message}`);
  await admin.from("profiles").insert({ id: user.user.id, full_name: name, role: "technician" }).throwOnError();
  const t = await admin.from("technicians").insert({ profile_id: user.user.id }).select("id").single();
  if (t.error) throw new Error(t.error.message);
  return t.data.id;
}

const madrid = (local: string) => zonedLocalToIso(local) as string;

describe("Issue #32 · getPlanningSource", () => {
  it("rango en Madrid, sin canceladas ni sin fecha; técnicos solo activos; inactivo conserva sus órdenes", async () => {
    const tag = `Plan ${randomUUID()}`;
    const monday = startOfWeekKey(`20${60 + Math.floor(Math.random() * 30)}-0${1 + Math.floor(Math.random() * 9)}-15`);
    const sunday = addDaysToKey(monday, 6);
    const active = await createTechnician(`${tag} activo`);
    const gone = await createTechnician(`${tag} baja`);
    const mk = (fields: Record<string, unknown>) => createOrder(admin, { client_id: clientId, title: tag, ...fields });
    // RN-09 (#64): «baja» necesita turno para tener una orden asignada (lun–vie de mañana).
    const monFri = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, shift: "morning" }));
    await admin.rpc("set_technician_week", { p_technician_id: gone, p_days: monFri }).throwOnError();

    const ids = {
      // Primer minuto del rango: sin técnico (00:00 no cae en ningún turno, RN-09).
      firstMinute: await mk({ scheduled_start: madrid(`${monday}T00:00`) }),
      sundayLate: await mk({ scheduled_start: madrid(`${sunday}T23:30`), scheduled_end: madrid(`${sunday}T23:59`) }),
      gone: await mk({ scheduled_start: madrid(`${monday}T10:00`), technician_id: gone, status: "assigned" }),
      before: await mk({ scheduled_start: madrid(`${addDaysToKey(monday, -1)}T22:59`) }), // sin fin: 1 h → 23:59, fuera
      after: await mk({ scheduled_start: madrid(`${addDaysToKey(monday, 7)}T00:00`) }),
      cancelled: await mk({ scheduled_start: madrid(`${monday}T12:00`) }),
      noDate: await mk({}),
    };
    await admin.rpc("cancel_work_order", { p_id: ids.cancelled }).throwOnError();
    await admin.rpc("set_technician_active", { p_id: gone, p_active: false }).throwOnError();

    const week = await getPlanningSource(monday, 7);
    const mine = week.orders.filter((x) => x.title === tag);
    expect(mine.map((x) => x.id).sort()).toEqual([ids.firstMinute, ids.sundayLate, ids.gone].sort());
    const goneOrder = mine.find((x) => x.id === ids.gone)!;
    expect(goneOrder).toMatchObject({ technician_id: gone, technician_name: `${tag} baja` });
    const late = mine.find((x) => x.id === ids.sundayLate)!;
    expect(late).toMatchObject({ technician_id: null, technician_name: null });
    expect(new Date(late.scheduled_end!).getTime()).toBe(new Date(madrid(`${sunday}T23:59`)).getTime());
    expect(week.technicians.map((t) => t.id)).toContain(active);
    expect(week.technicians.map((t) => t.id)).not.toContain(gone);

    // Día: solo el lunes en Madrid.
    const day = await getPlanningSource(monday, 1);
    expect(day.orders.filter((x) => x.title === tag).map((x) => x.id).sort()).toEqual([ids.firstMinute, ids.gone].sort());
  });

  it("criterio 7: trae las órdenes que solapan el rango aunque empiecen antes (sesión de admin)", async () => {
    session.client = admin;
    const tag = `PlanMulti ${randomUUID()}`;
    const monday = startOfWeekKey(`20${60 + Math.floor(Math.random() * 30)}-1${Math.floor(Math.random() * 3)}-10`);
    const prev = (n: number) => addDaysToKey(monday, -n);
    const mk = (start: string, end: string | null) =>
      createOrder(admin, { client_id: clientId, title: tag, scheduled_start: madrid(start), scheduled_end: end ? madrid(end) : null });

    const ids = {
      fromFriday: await mk(`${prev(3)}T10:00`, `${monday}T12:00`), // vie anterior → lunes
      wholeWeek: await mk(`${prev(3)}T10:00`, `${addDaysToKey(monday, 9)}T10:00`), // abarca toda la semana
      openLate: await mk(`${prev(1)}T23:30`, null), // sin fin: 1 h → 00:30 del lunes
      endsAtStart: await mk(`${prev(2)}T10:00`, `${monday}T00:00`), // termina justo al empezar el rango
      openEarly: await mk(`${prev(1)}T22:00`, null), // sin fin, acaba a las 23:00 del domingo
      startsAfter: await mk(`${addDaysToKey(monday, 7)}T00:00`, `${addDaysToKey(monday, 8)}T00:00`),
    };

    const week = await getPlanningSource(monday, 7);
    expect(week.orders.filter((x) => x.title === tag).map((x) => x.id).sort()).toEqual(
      [ids.fromFriday, ids.wholeWeek, ids.openLate].sort(),
    );
    // Día intermedio (miércoles): solo la que lo abarca entero.
    const wed = await getPlanningSource(addDaysToKey(monday, 2), 1);
    expect(wed.orders.filter((x) => x.title === tag).map((x) => x.id)).toEqual([ids.wholeWeek]);
  });

  it("RN-05: un técnico no obtiene datos (requireRole redirige)", async () => {
    session.client = await signIn("tecnico1@flow.local");
    try {
      await expect(getPlanningSource("2080-01-01", 7)).rejects.toThrow(/REDIRECT:/);
    } finally {
      session.client = admin;
    }
  });
});
