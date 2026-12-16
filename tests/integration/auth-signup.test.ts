// @vitest-environment node
// Issue #80 · Registro público desactivado (`enable_signup: false`). Solo el admin da altas (service_role).
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import { anonClient, serviceClient } from "./helpers";

describe("registro público de Supabase Auth", () => {
  it("signUp con la clave anon falla y no crea el usuario en auth.users", async () => {
    const email = `test-signup-${randomUUID()}@flow.local`;
    const { data, error } = await anonClient().auth.signUp({ email, password: "intruso-12345" });

    expect(error).not.toBeNull();
    expect(data.user).toBeNull();
    expect(data.session).toBeNull();

    const { data: list, error: listError } = await serviceClient().auth.admin.listUsers({ perPage: 1000 });
    expect(listError).toBeNull();
    expect(list.users.some((u) => u.email === email)).toBe(false);
  });
});
