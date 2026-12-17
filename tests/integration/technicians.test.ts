// @vitest-environment node
// Issue #17 · Técnicos (SPEC F-TEC-1 sin alta, F-TEC-2, RN-05, RN-06). Server Actions y consulta reales
// con el guard real sobre sesiones de Supabase local; solo se sustituyen las piezas de Next que exigen petición.
// Los técnicos que se modifican se crean aquí: el seed (Tomás, Teresa) solo se lee.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { anonClient, SEED, serviceClient, signIn } from "./helpers";

const session: { client?: SupabaseClient } = {};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const { updateTechnicianAction, setTechnicianActiveAction } = await import("@/lib/technicians/actions");
const { listTechnicians } = await import("@/lib/technicians/queries");

const idle = { status: "idle" as const, message: null, fieldErrors: {}, values: {} };
const idleStatus = { status: "idle" as const, message: null };

let admin: SupabaseClient;
let tech: SupabaseClient;

beforeAll(async () => {
  admin = await signIn("admin@flow.local");
  tech = await signIn("tecnico1@flow.local");
});

const uid = () => randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
const as = (client: SupabaseClient) => {
  session.client = client;
};

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

/** Técnico nuevo y activo (usuario de auth vía service role; perfil y ficha vía admin). */
async function createTechnician(name: string, specialty: string | null = null) {
  const { data: user, error } = await serviceClient().auth.admin.createUser({
    email: `tec-${randomUUID()}@flow.local`,
    password: `Aa1!${randomUUID()}`,
    email_confirm: true,
  });
  if (error || !user.user) throw new Error(`crear usuario: ${error?.message}`);
  await admin.from("profiles").insert({ id: user.user.id, full_name: name, role: "technician" }).throwOnError();
  const { data } = await admin
    .from("technicians")
    .insert({ profile_id: user.user.id, specialty, phone: "611" })
    .select("id, profile_id")
    .single()
    .throwOnError();
  return data!;
}

async function snapshot(id: string) {
  const { data } = await admin
    .from("technicians")
    .select("phone, specialty, is_active, profile:profiles!inner(full_name, role, is_active)")
    .eq("id", id)
    .single();
  return data;
}

async function lastLog(entityId: string) {
  const { data } = await admin
    .from("activity_logs")
    .select("action, entity_type, actor_id")
    .eq("entity_id", entityId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

describe("Issue #17 · técnicos", () => {
  it("F-TEC-1: lista con nombre de profiles; búsqueda (servidor) por nombre o especialidad y filtro de estado", async () => {
    as(admin);
    const seed = await listTechnicians({ q: "", status: "all" });
    const byId = Object.fromEntries(seed.map((t) => [t.id, t]));
    expect(byId[SEED.tech1]).toMatchObject({ full_name: "Tomás Técnico", specialty: "Climatización", phone: "600000001", is_active: true });
    expect(byId[SEED.tech2]).toMatchObject({ full_name: "Teresa Técnica", specialty: "Electricidad" });

    const id = uid();
    const t = await createTechnician(`Busca ${id}`, `Fontanería ${id}`);
    as(admin);
    const ids = async (q: string, status: "active" | "inactive" | "all" = "active") =>
      (await listTechnicians({ q, status })).map((r) => r.id);
    expect(await ids(`busca ${id.toLowerCase()}`)).toEqual([t.id]);
    expect(await ids(`FONTANERÍA ${id}`)).toEqual([t.id]);
    expect(await ids("climatiz")).toContain(SEED.tech1);
    expect(await ids("climatiz")).not.toContain(SEED.tech2);
    for (const q of [`${id}),full_name.ilike.*`, `,`, `"`, "%", "*"]) {
      await expect(listTechnicians({ q, status: "all" }), q).resolves.toBeInstanceOf(Array);
    }
    expect(await ids("%", "all")).toEqual([]);

    await setTechnicianActiveAction(idleStatus, form({ id: t.id, active: "false" }));
    expect(await ids(id, "active")).toEqual([]);
    expect(await ids(id, "inactive")).toEqual([t.id]);
    expect(await ids(id, "all")).toEqual([t.id]);
  });

  it("F-TEC-1: editar nombre, teléfono y especialidad persiste y se registra; validación en servidor sin escribir", async () => {
    const id = uid();
    const t = await createTechnician(`Edita ${id}`);
    as(admin);
    const res = await updateTechnicianAction(idle, form({ id: t.id, full_name: `  Editado ${id} `, phone: " 699 ", specialty: "Gas" }));
    expect(res.status, res.message ?? "").toBe("success");
    expect(await snapshot(t.id)).toEqual({
      phone: "699",
      specialty: "Gas",
      is_active: true,
      profile: { full_name: `Editado ${id}`, role: "technician", is_active: true },
    });
    expect(await lastLog(t.id)).toEqual({ action: "update", entity_type: "technician", actor_id: SEED.adminProfile });

    // Vaciar opcionales los deja a null.
    await updateTechnicianAction(idle, form({ id: t.id, full_name: `Editado ${id}`, phone: "", specialty: "" }));
    expect(await snapshot(t.id)).toMatchObject({ phone: null, specialty: null });

    // Nombre vacío y teléfono demasiado largo: errores por campo, valores conservados y nada escrito.
    const bad = await updateTechnicianAction(idle, form({ id: t.id, full_name: "  ", phone: "9".repeat(31), specialty: "X" }));
    expect(bad.status).toBe("error");
    expect(Object.keys(bad.fieldErrors).sort()).toEqual(["full_name", "phone"]);
    expect(bad.values.specialty).toBe("X");
    expect(await snapshot(t.id)).toMatchObject({ phone: null, specialty: null, profile: { full_name: `Editado ${id}` } });

    // Id no válido o inexistente: error legible, sin escrituras.
    expect((await updateTechnicianAction(idle, form({ id: "no-uuid", full_name: "X", phone: "", specialty: "" }))).status).toBe("error");
    const missing = await updateTechnicianAction(idle, form({ id: randomUUID(), full_name: "X", phone: "", specialty: "" }));
    expect(missing).toMatchObject({ status: "error", message: "El técnico ya no existe." });
  });

  it("F-TEC-2 / RN-06: desactivar y reactivar solo cambia technicians.is_active; DELETE no borra filas", async () => {
    const t = await createTechnician(`Baja ${uid()}`);
    as(admin);
    const off = await setTechnicianActiveAction(idleStatus, form({ id: t.id, active: "false" }));
    expect(off.status).toBe("success");
    expect(await lastLog(t.id)).toMatchObject({ action: "deactivate", entity_type: "technician" });
    // No toca el acceso del usuario (fuera de alcance): profiles.is_active sigue a true.
    expect(await snapshot(t.id)).toMatchObject({ is_active: false, profile: { is_active: true } });

    const on = await setTechnicianActiveAction(idleStatus, form({ id: t.id, active: "true" }));
    expect(on.status).toBe("success");
    expect(await snapshot(t.id)).toMatchObject({ is_active: true });

    expect((await setTechnicianActiveAction(idleStatus, form({ id: t.id, active: "maybe" }))).status).toBe("error");

    const del = await admin.from("technicians").delete().eq("id", t.id).select("id");
    expect(del.data ?? []).toEqual([]);
    const delProfile = await admin.from("profiles").delete().eq("id", t.profile_id).select("id");
    expect(delProfile.data ?? []).toEqual([]);
    const { count } = await admin.from("technicians").select("id", { count: "exact", head: true }).eq("id", t.id);
    expect(count).toBe(1);
  });

  it("RN-05: un técnico o un anónimo que llaman directamente a las acciones o a la consulta son redirigidos y no cambian nada", async () => {
    const before = await snapshot(SEED.tech2);
    as(tech);
    const edit = form({ id: SEED.tech2, full_name: "Hackeado", phone: "000", specialty: "X" });
    await expect(updateTechnicianAction(idle, edit)).rejects.toThrow("REDIRECT:/my-orders");
    await expect(setTechnicianActiveAction(idleStatus, form({ id: SEED.tech2, active: "false" }))).rejects.toThrow("REDIRECT:/my-orders");
    await expect(listTechnicians({ q: "", status: "all" })).rejects.toThrow("REDIRECT:/my-orders");

    as(anonClient());
    await expect(updateTechnicianAction(idle, edit)).rejects.toThrow("REDIRECT:/login");
    await expect(setTechnicianActiveAction(idleStatus, form({ id: SEED.tech2, active: "false" }))).rejects.toThrow("REDIRECT:/login");
    await expect(listTechnicians({ q: "", status: "all" })).rejects.toThrow("REDIRECT:/login");

    expect(await snapshot(SEED.tech2)).toEqual(before);

    // Segunda barrera (RLS): el técnico no ve a otros ni escribe por API (ni en su propia ficha).
    const seen = await tech.from("technicians").select("id");
    expect((seen.data ?? []).map((r) => r.id)).toEqual([SEED.tech1]);
    const upd = await tech.from("technicians").update({ phone: "000" }).in("id", [SEED.tech1, SEED.tech2]).select("id");
    expect(upd.data ?? []).toEqual([]);
    const updProfile = await tech.from("profiles").update({ full_name: "Hackeado" }).neq("id", SEED.adminProfile).select("id");
    expect(updProfile.data ?? []).toEqual([]);
  });
});

describe("Issue #17 · RPC atómicas (DATABASE §4, «Funciones RPC»)", () => {
  const logCount = async (entityId: string, action?: string) => {
    let q = admin.from("activity_logs").select("id", { count: "exact", head: true }).eq("entity_id", entityId);
    if (action) q = q.eq("action", action);
    const { count } = await q;
    return count;
  };

  it("atomicidad: si falla un paso (full_name null viola NOT NULL) no se guarda nada en technicians, profiles ni activity_logs", async () => {
    const t = await createTechnician(`Atom ${uid()}`, "Original");
    const before = await snapshot(t.id);
    const logsBefore = await logCount(t.id);
    const { error } = await admin.rpc("update_technician", {
      p_id: t.id,
      p_full_name: null as unknown as string,
      p_phone: "699999999",
      p_specialty: "Cambiada",
    });
    expect(error?.code).toBe("23502");
    expect(await snapshot(t.id)).toEqual(before);
    expect(before).toMatchObject({ phone: "611", specialty: "Original" });
    expect(await logCount(t.id)).toBe(logsBefore);
  });

  it("RN-05: un técnico recibe 42501 en ambas RPC; anon no tiene permiso de ejecución; inexistente → mensaje legible", async () => {
    const before = await snapshot(SEED.tech2);
    const logsBefore = await logCount(SEED.tech2);
    for (const client of [tech, anonClient()]) {
      const up = await client.rpc("update_technician", { p_id: SEED.tech2, p_full_name: "Hackeado", p_phone: "000", p_specialty: "X" });
      const st = await client.rpc("set_technician_active", { p_id: SEED.tech2, p_active: false });
      expect(up.error?.code).toBe("42501");
      expect(st.error?.code).toBe("42501");
      if (client === tech) {
        expect(up.error?.message).toMatch(/RN-05/);
        expect(st.error?.message).toMatch(/RN-05/);
      } else {
        // Rechazo por privilegio (REVOKE), no por la comprobación interna de la función.
        expect(up.error?.message).toMatch(/permission denied for function/);
        expect(st.error?.message).toMatch(/permission denied for function/);
      }
    }
    expect(await snapshot(SEED.tech2)).toEqual(before);
    expect(await logCount(SEED.tech2)).toBe(logsBefore);

    as(admin);
    const missing = await setTechnicianActiveAction(idleStatus, form({ id: randomUUID(), active: "false" }));
    expect(missing).toEqual({ status: "error", message: "El técnico ya no existe." });
  });

  it("RN-04: una edición y una desactivación correctas escriben exactamente un log cada una", async () => {
    const id = uid();
    const t = await createTechnician(`Log ${id}`);
    as(admin);
    expect(await logCount(t.id)).toBe(0);
    const ed = await updateTechnicianAction(idle, form({ id: t.id, full_name: `Log2 ${id}`, phone: "", specialty: "" }));
    expect(ed.status, ed.message ?? "").toBe("success");
    expect(await logCount(t.id)).toBe(1);
    expect(await logCount(t.id, "update")).toBe(1);
    const off = await setTechnicianActiveAction(idleStatus, form({ id: t.id, active: "false" }));
    expect(off).toEqual({ status: "success", message: `Técnico «Log2 ${id}» desactivado.` });
    expect(await logCount(t.id)).toBe(2);
    expect(await logCount(t.id, "deactivate")).toBe(1);
  });
});
