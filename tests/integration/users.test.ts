// @vitest-environment node
// Issue #19 · Usuarios (SPEC §3.7 F-USR, RN-05, RN-06; DATABASE §4). Server Actions, consulta y RPC reales
// con sesiones de Supabase local. Solo se sustituyen las piezas de Next que exigen petición.
// Los usuarios que se crean llevan email único `test-…@flow.local`; el seed no se bloquea.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { anonClient, enrollTotp, localEnv, SEED, serviceClient, signIn } from "./helpers";

const session: { client?: SupabaseClient } = {};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

// El cliente admin lee el entorno del proceso; se toma de `supabase status` (sin .env*).
const env = localEnv();
process.env.NEXT_PUBLIC_SUPABASE_URL = env.url;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = env.anonKey;
process.env.SUPABASE_SERVICE_ROLE_KEY = env.serviceKey;

const { createUserAction, setUserActiveAction } = await import("@/lib/users/actions");
const { listUsers } = await import("@/lib/users/queries");
const { requireUser } = await import("@/lib/auth/session");

const idle = { status: "idle" as const, message: null, fieldErrors: {}, values: {} };
const idleStatus = { status: "idle" as const, message: null };
const TEMP = "Temporal-123";
const TECH2_PROFILE = "00000000-0000-4000-a000-000000000003";

let admin: SupabaseClient;
let tech: SupabaseClient;

beforeAll(async () => {
  admin = await signIn("admin@flow.local");
  tech = await signIn("tecnico1@flow.local");
});

const as = (client: SupabaseClient) => {
  session.client = client;
};
const email = () => `test-${randomUUID()}@flow.local`;

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

async function authUserByEmail(mail: string) {
  const { data } = await serviceClient().auth.admin.listUsers({ perPage: 1000 });
  return data.users.find((u) => u.email === mail);
}

async function createUser(role: "admin" | "technician", extra: Record<string, string> = {}) {
  const mail = email();
  const name = `Test ${role} ${randomUUID().slice(0, 8)}`;
  as(admin);
  const res = await createUserAction(
    idle,
    form({ full_name: name, email: mail, role, password: TEMP, phone: "", specialty: "", ...extra }),
  );
  expect(res.status, res.message ?? "").toBe("success");
  const user = await authUserByEmail(mail);
  return { id: user!.id, email: mail, name, res };
}

describe("Issue #19 · alta de usuarios", () => {
  it("CA-1: el admin crea un técnico; inicia sesión con la contraseña temporal, tiene perfil técnico, ficha y log", async () => {
    const u = await createUser("technician", { phone: "611222333", specialty: "Gas" });
    expect(JSON.stringify(u.res)).not.toContain(TEMP);

    const client = await signIn(u.email, TEMP);
    as(client);
    expect(await requireUser()).toMatchObject({ id: u.id, role: "technician" });

    const { data: t } = await admin
      .from("technicians")
      .select("phone, specialty, is_active, profile:profiles!inner(full_name, role, is_active)")
      .eq("profile_id", u.id)
      .single();
    expect(t).toEqual({ phone: "611222333", specialty: "Gas", is_active: true, profile: { full_name: u.name, role: "technician", is_active: true } });
    const { data: log } = await admin.from("activity_logs").select("action, actor_id").eq("entity_id", u.id).single();
    expect(log).toEqual({ action: "create", actor_id: SEED.adminProfile });

    as(admin);
    const listed = await listUsers({ q: u.email.toUpperCase(), status: "active" });
    expect(listed.map((r) => [r.email, r.role])).toEqual([[u.email, "technician"]]);
  });

  it("CA-2: el admin crea otro admin (sin ficha de técnico) que inicia sesión con rol admin", async () => {
    const u = await createUser("admin", { phone: "999", specialty: "Ignorada" });
    // RN-14 (#101): sin factor, la sesión aal1 solo lleva a activarlo; tras activarlo entra como admin.
    const fresh = await signIn(u.email, TEMP);
    as(fresh);
    await expect(requireUser()).rejects.toThrow("REDIRECT:/mfa/setup");
    await enrollTotp(fresh);
    expect(await requireUser()).toMatchObject({ id: u.id, role: "admin" });
    const { count } = await admin.from("technicians").select("id", { count: "exact", head: true }).eq("profile_id", u.id);
    expect(count).toBe(0);
  });

  it("CA-3: email repetido o contraseña corta → error legible por campo y nada creado", async () => {
    as(admin);
    const dup = await createUserAction(
      idle,
      form({ full_name: "Duplicado", email: " ADMIN@flow.local ", role: "technician", password: TEMP, phone: "", specialty: "" }),
    );
    expect(dup.status).toBe("error");
    expect(dup.fieldErrors.email).toBe("Ya existe un usuario con este email.");
    expect(dup.values).not.toHaveProperty("password");

    const mail = email();
    const short = await createUserAction(
      idle,
      form({ full_name: "Corta", email: mail, role: "technician", password: "1234567", phone: "", specialty: "" }),
    );
    expect(short.status).toBe("error");
    expect(short.fieldErrors.password).toMatch(/al menos 10 caracteres/);
    expect(await authUserByEmail(mail)).toBeUndefined();
    // Solo filas de este test (otros archivos crean usuarios en paralelo): el email repetido sigue siendo uno.
    const users = (await serviceClient().auth.admin.listUsers({ perPage: 1000 })).data.users;
    expect(users.filter((u) => u.email?.toLowerCase() === "admin@flow.local")).toHaveLength(1);
    const { count } = await admin.from("profiles").select("id", { count: "exact", head: true }).in("full_name", ["Duplicado", "Corta"]);
    expect(count).toBe(0);
  });

  it("todo o nada: si falla register_user_profile tras crear el usuario en Auth, el usuario se borra de Auth", async () => {
    // Sesión de admin real cuyo rpc falla (simula un fallo de la transacción después del alta en Auth).
    const failing = new Proxy(admin, {
      get(target, prop, receiver) {
        if (prop === "rpc") return async () => ({ data: null, error: { code: "XX000", message: "fallo simulado" } });
        return Reflect.get(target, prop, receiver);
      },
    });
    as(failing);
    const mail = email();
    const res = await createUserAction(
      idle,
      form({ full_name: "Rollback", email: mail, role: "technician", password: TEMP, phone: "", specialty: "" }),
    );
    expect(res).toMatchObject({ status: "error", message: "No se pudo crear el usuario. Inténtalo de nuevo." });
    expect(await authUserByEmail(mail)).toBeUndefined();
    await expect(signIn(mail, TEMP)).rejects.toThrow();
  });
});

describe("Issue #19 · bloqueo de acceso", () => {
  it("CA-4: bloquear impide el login y expulsa la sesión abierta; desbloquear lo devuelve; no se borra ninguna fila", async () => {
    const u = await createUser("technician");
    const open = await signIn(u.email, TEMP);

    as(admin);
    const off = await setUserActiveAction(idleStatus, form({ id: u.id, active: "false" }));
    expect(off).toEqual({ status: "success", message: `Acceso de «${u.name}» bloqueado.` });
    await expect(signIn(u.email, TEMP)).rejects.toThrow();
    as(open);
    await expect(requireUser()).rejects.toThrow("REDIRECT:/login");

    const state = async () =>
      (
        await admin
          .from("technicians")
          .select("is_active, profile:profiles!inner(is_active)")
          .eq("profile_id", u.id)
          .single()
      ).data;
    expect(await state()).toEqual({ is_active: false, profile: { is_active: false } });
    as(admin);
    expect((await listUsers({ q: u.email, status: "inactive" })).map((r) => r.id)).toEqual([u.id]);

    const on = await setUserActiveAction(idleStatus, form({ id: u.id, active: "true" }));
    expect(on.status).toBe("success");
    const again = await signIn(u.email, TEMP);
    as(again);
    expect(await requireUser()).toMatchObject({ id: u.id });
    expect((await state())?.profile).toEqual({ is_active: true });

    const { data: logs } = await admin.from("activity_logs").select("action").eq("entity_id", u.id).order("created_at");
    // F-ACT-1 (Issue #35): la reactivación es una acción propia, `activate`.
    expect(logs?.map((l) => l.action)).toEqual(["create", "deactivate", "activate"]);
    // RN-06: el admin no puede borrar el perfil por API.
    const del = await admin.from("profiles").delete().eq("id", u.id).select("id");
    expect(del.data ?? []).toEqual([]);
    expect(await authUserByEmail(u.email)).toBeDefined();
  });

  it("CA-5: el admin no puede bloquearse a sí mismo (acción y RPC)", async () => {
    as(admin);
    expect(await setUserActiveAction(idleStatus, form({ id: SEED.adminProfile, active: "false" }))).toEqual({
      status: "error",
      message: "No puedes bloquear tu propio acceso.",
    });
    const rpc = await admin.rpc("set_user_active", { p_user_id: SEED.adminProfile, p_active: false });
    expect(rpc.error?.code).toBe("23514");
    const { data } = await admin.from("profiles").select("is_active").eq("id", SEED.adminProfile).single();
    expect(data?.is_active).toBe(true);
    await expect(signIn("admin@flow.local")).resolves.toBeDefined();
  });

  it("revoke_user_sessions: bloquear cierra las sesiones (el refresh token antiguo no sirve tras desbloquear); un técnico recibe 42501", async () => {
    const u = await createUser("technician");
    const open = await signIn(u.email, TEMP);
    const { data: before } = await open.auth.getSession();
    const oldRefresh = before.session!.refresh_token;

    as(admin);
    expect((await setUserActiveAction(idleStatus, form({ id: u.id, active: "false" }))).status).toBe("success");
    expect((await setUserActiveAction(idleStatus, form({ id: u.id, active: "true" }))).status).toBe("success");

    const reuse = await anonClient().auth.refreshSession({ refresh_token: oldRefresh });
    expect(reuse.error).not.toBeNull();
    expect(reuse.data.session).toBeNull();
    as(open);
    await expect(requireUser()).rejects.toThrow("REDIRECT:/login");
    await expect(signIn(u.email, TEMP)).resolves.toBeDefined();

    const victim = await signIn(u.email, TEMP);
    const { data: live } = await victim.auth.getSession();
    const direct = await tech.rpc("revoke_user_sessions", { p_user_id: u.id });
    expect(direct.error?.code).toBe("42501");
    expect(direct.error?.message).toMatch(/RN-05/);
    const still = await anonClient().auth.refreshSession({ refresh_token: live.session!.refresh_token });
    expect(still.error).toBeNull();
  });
});

describe("Issue #19 · RN-05", () => {
  it("CA-6: técnico y anónimo son redirigidos por acciones y consulta; las RPC les rechazan (list_users SECURITY DEFINER incluida)", async () => {
    const mail = email();
    const create = form({ full_name: "Intruso", email: mail, role: "admin", password: TEMP, phone: "", specialty: "" });
    for (const [client, target] of [
      [tech, "/my-orders"],
      [anonClient(), "/login"],
    ] as const) {
      as(client);
      await expect(createUserAction(idle, create)).rejects.toThrow(`REDIRECT:${target}`);
      await expect(setUserActiveAction(idleStatus, form({ id: TECH2_PROFILE, active: "false" }))).rejects.toThrow(`REDIRECT:${target}`);
      await expect(listUsers({ q: "", status: "all" })).rejects.toThrow(`REDIRECT:${target}`);

      const list = await client.rpc("list_users");
      const reg = await client.rpc("register_user_profile", {
        p_user_id: randomUUID(),
        p_full_name: "Intruso",
        p_role: "admin",
        p_phone: null,
        p_specialty: null,
      });
      const st = await client.rpc("set_user_active", { p_user_id: TECH2_PROFILE, p_active: false });
      for (const r of [list, reg, st]) {
        expect(r.data ?? null).toBeNull();
        expect(r.error?.code).toBe("42501");
        expect(r.error?.message).toMatch(client === tech ? /RN-05/ : /permission denied for function/);
      }
    }
    expect(await authUserByEmail(mail)).toBeUndefined();
    const { data } = await admin.from("profiles").select("is_active").eq("id", TECH2_PROFILE).single();
    expect(data?.is_active).toBe(true);
  });
});

describe("Issue #84 · RN-12 admin principal", () => {
  const OWNER = SEED.adminProfile;
  const ownerState = async () =>
    (await serviceClient().from("profiles").select("is_active, role, is_owner").eq("id", OWNER).single()).data;

  it("CA-1: otro admin no puede bloquear al principal (acción sin ban en Auth, RPC, update directo ni revocar sesiones)", async () => {
    const other = await createUser("admin");
    const otherClient = await signIn(other.email, TEMP);
    await enrollTotp(otherClient); // RN-14: admin completo (aal2), no una sesión a medias
    const ownerSession = await signIn("admin@flow.local");
    const { data: s } = await ownerSession.auth.getSession();

    as(otherClient);
    expect(await setUserActiveAction(idleStatus, form({ id: OWNER, active: "false" }))).toEqual({
      status: "error",
      message: "No se puede bloquear al administrador principal.",
    });
    const { data: authOwner } = await serviceClient().auth.admin.getUserById(OWNER);
    expect(authOwner.user?.banned_until ?? null).toBeNull();

    const rpc = await otherClient.rpc("set_user_active", { p_user_id: OWNER, p_active: false });
    expect(rpc.error?.code).toBe("42501");
    expect(rpc.error?.message).toMatch(/RN-12/);
    for (const patch of [{ is_active: false }, { role: "technician" }]) {
      const upd = await otherClient.from("profiles").update(patch).eq("id", OWNER).select("id");
      expect(upd.error?.code).toBe("42501");
      expect(upd.error?.message).toMatch(/RN-12/);
    }
    const revoke = await otherClient.rpc("revoke_user_sessions", { p_user_id: OWNER });
    expect(revoke.error?.code).toBe("42501");
    expect(revoke.error?.message).toMatch(/RN-12/);

    expect(await ownerState()).toEqual({ is_active: true, role: "admin", is_owner: true });
    const refresh = await anonClient().auth.refreshSession({ refresh_token: s.session!.refresh_token });
    expect(refresh.error).toBeNull();
  });

  it("CA-2: nadie de la app pone ni quita is_owner (update ni insert) y solo puede haber uno", async () => {
    const other = await createUser("admin");
    const otherClient = await signIn(other.email, TEMP);
    await enrollTotp(otherClient); // RN-14: admin completo (aal2), no una sesión a medias
    const attempts = [
      otherClient.from("profiles").update({ is_owner: true }).eq("id", other.id).select("id"),
      otherClient.from("profiles").update({ is_owner: false }).eq("id", OWNER).select("id"),
      admin.from("profiles").update({ is_owner: false }).eq("id", OWNER).select("id"),
      otherClient
        .from("profiles")
        .insert({ id: randomUUID(), full_name: "Intruso", role: "admin", is_owner: true })
        .select("id"),
    ];
    for (const r of await Promise.all(attempts)) {
      expect(r.error?.code).toBe("42501");
      expect(r.error?.message).toMatch(/RN-12/);
    }
    expect(await ownerState()).toMatchObject({ is_owner: true });

    // Incluso desde service_role (fuera del trigger) el índice único impide un segundo principal.
    const second = await serviceClient().from("profiles").update({ is_owner: true }).eq("id", other.id).select("id");
    try {
      expect(second.error?.code).toBe("23505");
    } finally {
      if (!second.error) await serviceClient().from("profiles").update({ is_owner: false }).eq("id", other.id);
    }
    const { count } = await serviceClient().from("profiles").select("id", { count: "exact", head: true }).eq("is_owner", true);
    expect(count).toBe(1);
  });
});
