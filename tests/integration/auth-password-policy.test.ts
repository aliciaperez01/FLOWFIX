// @vitest-environment node
// Issue #109 · CA-2: Supabase Auth local aplica la misma política que producción (config.jsonc).
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";

import { serviceClient } from "./helpers";

const created: string[] = [];

afterAll(async () => {
  for (const id of created) await serviceClient().auth.admin.deleteUser(id);
});

async function create(password: string) {
  const email = `test-pwd-${randomUUID()}@flow.local`;
  const res = await serviceClient().auth.admin.createUser({ email, password, email_confirm: true });
  if (res.data.user) created.push(res.data.user.id);
  return res;
}

describe("política de contraseñas de Supabase Auth local (CA-2)", () => {
  it("rechaza sin símbolo y con 9 caracteres; acepta una válida", async () => {
    const noSymbol = await create("Temporal1234");
    expect(noSymbol.error?.code).toBe("weak_password");
    expect(noSymbol.data.user).toBeNull();

    const short = await create("Aa1!aaaaa");
    expect(short.error?.code).toBe("weak_password");
    expect(short.data.user).toBeNull();

    const ok = await create("Temporal-123");
    expect(ok.error).toBeNull();
    expect(ok.data.user?.id).toBeTruthy();
  });
});
