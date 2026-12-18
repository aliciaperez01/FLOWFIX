import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Issue #26 · ARCHITECTURE §8: clasificación de errores de BD, registro sin
 * datos sensibles y mensajes de usuarios (SELF_BLOCK solo con 23514).
 */

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({
  requireRole: vi.fn(async () => ({ id: "00000000-0000-4000-8000-000000000001", role: "admin" })),
}));
const rpc = vi.fn();
// La acción consulta antes si el destino es el admin principal (RN-12, #84): aquí no lo es.
const ownerQuery = {
  select: () => ownerQuery,
  eq: () => ownerQuery,
  maybeSingle: async () => ({ data: { is_owner: false }, error: null }),
};
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({ rpc, from: () => ownerQuery })) }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ auth: { admin: { updateUserById: vi.fn(async () => ({ error: null })) } } }),
}));

import { classifyDbError } from "@/lib/errors/db";
import { logServerError } from "@/lib/errors/log";
import { setUserActiveAction } from "@/lib/users/actions";

describe("classifyDbError (criterio 3)", () => {
  it("traduce cada código a su categoría", () => {
    expect(classifyDbError({ code: "42501", message: "x" })).toBe("forbidden");
    expect(classifyDbError({ code: "P0002" })).toBe("not_found");
    expect(classifyDbError({ code: "PGRST116" })).toBe("not_found");
    expect(classifyDbError({ code: "23505" })).toBe("conflict");
    expect(classifyDbError({ code: "23514" })).toBe("rule");
    expect(classifyDbError({ code: "P0001" })).toBe("rule");
    expect(classifyDbError(new TypeError("fetch failed"))).toBe("network");
    expect(classifyDbError({ code: "", message: "TypeError: fetch failed" })).toBe("network");
    expect(classifyDbError({ code: "22P02", message: "invalid input" })).toBe("unknown");
    expect(classifyDbError(null)).toBe("unknown");
  });

  it("#121: un TypeError propio es unknown; con causa de red, network", () => {
    expect(classifyDbError(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe("unknown");
    expect(classifyDbError(new TypeError("terminated", { cause: { code: "ECONNRESET" } }))).toBe("network");
  });
});

describe("logServerError (criterio 4)", () => {
  const error = {
    code: "23505",
    message: 'duplicate key value violates unique constraint "clients_tax_id_key"',
    details: "Key (tax_id)=(B12345678) already exists.",
    hint: "pista-secreta",
  };
  const context = { clientId: "c1", password: "p", accessToken: "t", email: "a@b.c", cookie: "k", apiKey: "s" };
  // conflict y rule se registran con console.warn; el resto, con console.error (#121).
  let spy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    spy.mockRestore();
    errorSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  it("en producción no incluye message/details/hint ni claves sensibles", () => {
    vi.stubEnv("NODE_ENV", "production");
    logServerError("clients.create", error, context);
    const line = String(spy.mock.calls[0][0]);
    const entry = JSON.parse(line);
    expect(entry).toMatchObject({ category: "FLOW_VAL", operation: "clients.create", code: "23505" });
    expect(entry.constraint).toBe("clients_tax_id_key");
    expect(entry.context).toEqual({ clientId: "c1" });
    for (const leak of ["duplicate key", "B12345678", "pista-secreta", "a@b.c", '"password"', "accessToken"]) {
      expect(line).not.toContain(leak);
    }
  });

  it("en desarrollo sí incluye el message", () => {
    vi.stubEnv("NODE_ENV", "development");
    logServerError("clients.create", error, context);
    const entry = JSON.parse(String(spy.mock.calls[0][0]));
    expect(entry.message).toBe(error.message);
    expect(entry.context).toEqual({ clientId: "c1" });
  });

  it("#121: conflict y rule → warn; el resto, incluido forbidden → error", () => {
    const cases = [
      ["23505", "warn"], ["23514", "warn"], ["P0001", "warn"],
      ["42501", "error"], ["P0002", "error"], ["22P02", "error"],
    ] as const;
    for (const [code, level] of cases) {
      spy.mockClear();
      errorSpy.mockClear();
      logServerError("op", { code });
      const [used, unused] = level === "warn" ? [spy, errorSpy] : [errorSpy, spy];
      expect(used, code).toHaveBeenCalledTimes(1);
      expect(unused, code).not.toHaveBeenCalled();
      expect(JSON.parse(String(used.mock.calls[0][0])).level, code).toBe(level);
    }
  });
});

describe("usuarios: SELF_BLOCK solo con 23514 (criterio 5)", () => {
  const form = () => {
    const fd = new FormData();
    fd.set("id", "00000000-0000-4000-8000-000000000002");
    fd.set("active", "false");
    return fd;
  };

  beforeEach(() => vi.spyOn(console, "warn").mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it("23514 → autobloqueo; P0001 → mensaje genérico", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "23514", message: "x" } });
    expect(await setUserActiveAction({ status: "idle" } as never, form())).toEqual({
      status: "error",
      message: "No puedes bloquear tu propio acceso.",
    });

    rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "otra regla" } });
    expect(await setUserActiveAction({ status: "idle" } as never, form())).toEqual({
      status: "error",
      message: "No se pudo cambiar el acceso. Inténtalo de nuevo.",
    });
  });
});
