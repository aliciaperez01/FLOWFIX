// @vitest-environment node
// Issue #101 · RN-14 doble factor de administradores (ARCHITECTURE §5.3, DATABASE «MFA en BD»).
// Cada test usa su propio admin: Supabase Auth invalida las sesiones aal1 de un usuario cuando
// otra sesión suya verifica el factor, y el admin del seed se usa en paralelo en otros archivos.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { enrollTotp, SEED, serviceClient, signIn } from "./helpers";

const session: { client?: SupabaseClient } = {};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const { requireRole } = await import("@/lib/auth/session");

const PASSWORD = "Mfa-test-123";

/* Admin nuevo creado con service_role (usuario de Auth + perfil). */
async function createAdmin(opts: { demo?: boolean } = {}) {
  const email = `test-mfa-${randomUUID()}@flow.local`;
  const svc = serviceClient();
  const { data, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error || !data.user) throw new Error(`crear usuario: ${error?.message}`);
  const { error: pErr } = await svc
    .from("profiles")
    .insert({ id: data.user.id, full_name: "Admin MFA test", role: "admin", is_demo: opts.demo ?? false });
  if (pErr) throw new Error(`crear perfil: ${pErr.message}`);
  return { id: data.user.id, email };
}

let seedAdmin: SupabaseClient;

beforeAll(async () => {
  seedAdmin = await signIn("admin@flow.local");
});

describe("Issue #101 · RN-14 blindaje en BD", () => {
  it("CA-3: sesión aal1 de un admin con factor: tablas de admin vacías, RPC de admin con error y guard que redirige a /mfa/verify", async () => {
    const u = await createAdmin();
    const first = await signIn(u.email, PASSWORD, { aal1: true });
    const secret = await enrollTotp(first);
    await first.auth.signOut({ scope: "local" });

    const aal1 = await signIn(u.email, PASSWORD, { aal1: true });
    expect((await aal1.auth.mfa.getAuthenticatorAssuranceLevel()).data?.currentLevel).toBe("aal1");

    // Tablas de admin: RLS no le reconoce como admin.
    for (const table of ["clients", "work_orders", "technicians", "activity_logs", "services", "quotes"]) {
      const { data, error } = await aal1.from(table).select("id").limit(5);
      expect(error, table).toBeNull();
      expect(data, table).toEqual([]);
    }
    // Ni siquiera ve otros perfiles: solo el suyo.
    const { data: profiles } = await aal1.from("profiles").select("id");
    expect(profiles).toEqual([{ id: u.id }]);

    // RPC de admin rechazadas.
    const rpcs = [
      aal1.rpc("list_users"),
      aal1.rpc("set_user_active", { p_user_id: SEED.tech1, p_active: false }),
      aal1.rpc("create_client", {
        p_name: `MFA ${randomUUID()}`, p_tax_id: null, p_contact_name: null, p_email: null, p_phone: null, p_address: null,
      }),
    ];
    for (const r of await Promise.all(rpcs)) {
      expect(r.error?.code).toBe("42501");
    }
    const { data: isAdmin } = await aal1.rpc("is_admin");
    expect(isAdmin).toBe(false);

    // Inserción directa en una tabla de admin.
    const ins = await aal1.from("clients").insert({ name: `MFA ${randomUUID()}` }).select("id");
    expect(ins.error).not.toBeNull();

    // Guard de servidor: a /mfa/verify.
    session.client = aal1;
    await expect(requireRole("admin")).rejects.toThrow("REDIRECT:/mfa/verify");

    // Con el código pasa a aal2 y recupera el acceso (control positivo).
    const aal2 = await signIn(u.email, PASSWORD, { totpSecret: secret });
    expect((await aal2.from("clients").select("id").limit(1)).data).toHaveLength(1);
    session.client = aal2;
    expect(await requireRole("admin")).toMatchObject({ id: u.id, role: "admin", mfaPending: false });
  });
});

describe("Issue #101 · RN-14 usuarios de demo", () => {
  it("CA-4: admin is_demo entra solo con contraseña, ve datos de admin y sigue sin poder bloquear al principal", async () => {
    const demo = await createAdmin({ demo: true });
    const client = await signIn(demo.email, PASSWORD, { aal1: true });
    expect((await client.auth.mfa.getAuthenticatorAssuranceLevel()).data?.currentLevel).toBe("aal1");

    session.client = client;
    expect(await requireRole("admin")).toMatchObject({ id: demo.id, role: "admin", isDemo: true, mfaPending: false });
    expect((await client.from("clients").select("id").limit(1)).data).toHaveLength(1);

    // RN-12: no bloquea al principal.
    const rpc = await client.rpc("set_user_active", { p_user_id: SEED.adminProfile, p_active: false });
    expect(rpc.error?.code).toBe("42501");
    expect(rpc.error?.message).toMatch(/RN-12/);
    const { data: owner } = await serviceClient().from("profiles").select("is_active").eq("id", SEED.adminProfile).single();
    expect(owner?.is_active).toBe(true);

    // Tampoco se quita la marca de demo a sí mismo.
    const self = await client.from("profiles").update({ is_demo: false }).eq("id", demo.id).select("id");
    expect(self.error?.code).toBe("42501");
  });

  it("CA-4: ningún admin desde la app pone ni quita is_demo (update ni insert); service_role sí", async () => {
    const plain = await createAdmin();
    const demo = await createAdmin({ demo: true });
    const attempts = [
      seedAdmin.from("profiles").update({ is_demo: true }).eq("id", plain.id).select("id"),
      seedAdmin.from("profiles").update({ is_demo: false }).eq("id", demo.id).select("id"),
      seedAdmin.from("profiles").update({ is_demo: true }).eq("id", SEED.adminProfile).select("id"),
      seedAdmin
        .from("profiles")
        .insert({ id: randomUUID(), full_name: "Intruso demo", role: "admin", is_demo: true })
        .select("id"),
    ];
    for (const r of await Promise.all(attempts)) {
      expect(r.error?.code).toBe("42501");
    }
    const { data } = await serviceClient().from("profiles").select("id, is_demo").in("id", [plain.id, demo.id]);
    expect(Object.fromEntries(data!.map((p) => [p.id, p.is_demo]))).toEqual({ [plain.id]: false, [demo.id]: true });

    // service_role sí puede (script de #102), pero nunca sobre el principal (CHECK).
    const ok = await serviceClient().from("profiles").update({ is_demo: true }).eq("id", plain.id).select("id");
    expect(ok.error).toBeNull();
    const owner = await serviceClient().from("profiles").update({ is_demo: true }).eq("id", SEED.adminProfile).select("id");
    expect(owner.error?.code).toBe("23514");
  });
});
