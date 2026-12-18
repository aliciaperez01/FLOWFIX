// @vitest-environment node
// Issue #121 · ARCHITECTURE §8: Supabase caído no equivale a «sin sesión», y nunca da acceso.
// Clientes reales de Supabase con `fetch` sustituido, para probar sus errores tal como llegan.
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

let cookieList: { name: string; value: string }[] = [];
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => cookieList, set: () => {} }) }));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), connection: async () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/errors/log", () => ({ logServerError: vi.fn() }));

vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://local.test");
vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");

const { getCurrentUser, requireRole } = await import("@/lib/auth/session");
const { updateSession } = await import("@/lib/supabase/proxy");

const USER = { id: "00000000-0000-4000-b000-000000000001", aud: "authenticated", factors: [] };
const PROFILE = { id: USER.id, full_name: "Téc", role: "technician", is_active: true, is_demo: false };

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: USER.id, exp, aal: "aal1" })}.${b64("firma")}`;
const session = { access_token: jwt, refresh_token: "r", expires_at: exp, expires_in: 3600, token_type: "bearer", user: USER };
const SESSION_COOKIE = { name: "sb-local-auth-token", value: `base64-${b64(session)}` };

const json = (status: number, body: unknown) => async () => Response.json(body, { status });
const networkDown = async (): Promise<Response> => {
  throw new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } });
};

let auth: () => Promise<Response>;
let profiles: () => Promise<Response>;
vi.stubGlobal("fetch", (input: unknown) => (String(input).includes("/auth/v1/") ? auth() : profiles()));

beforeEach(() => {
  cookieList = [SESSION_COOKIE];
  auth = json(200, USER);
  profiles = json(200, [PROFILE]);
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const UNAVAILABLE: [string, () => Promise<Response>][] = [
  ["red", networkDown],
  ["500", json(500, { msg: "Unexpected failure" })],
  ["503 sin JSON", async () => new Response("<html>", { status: 503 })],
];
const INVALID: [string, () => Promise<Response>][] = [
  ["revocada", json(403, { error_code: "session_not_found", msg: "x" })],
  ["token inválido", json(401, { error_code: "bad_jwt", msg: "x" })],
];

describe("getCurrentUser", () => {
  it("con sesión y perfil activo devuelve el usuario", async () => {
    expect(await getCurrentUser()).toMatchObject({ id: USER.id, role: "technician" });
  });

  it.each(UNAVAILABLE)("Auth no responde (%s): lanza y no redirige a /login", async (_name, response) => {
    auth = response;
    await expect(getCurrentUser()).rejects.toThrow("No se pudo comprobar la sesión.");
    await expect(requireRole("technician")).rejects.toThrow("No se pudo comprobar la sesión.");
  });

  it("falla la consulta de profiles: lanza", async () => {
    profiles = json(500, { code: "XX000", message: "x" });
    await expect(getCurrentUser()).rejects.toThrow("No se pudo comprobar la sesión.");
  });

  it.each(INVALID)("sesión %s (4xx): null y el guard redirige a /login", async (_name, response) => {
    auth = response;
    expect(await getCurrentUser()).toBeNull();
    await expect(requireRole("technician")).rejects.toThrow("REDIRECT /login");
  });

  it("sin cookie, perfil inactivo o inexistente: null", async () => {
    profiles = json(200, [{ ...PROFILE, is_active: false }]);
    expect(await getCurrentUser()).toBeNull();
    profiles = json(200, []);
    expect(await getCurrentUser()).toBeNull();
    cookieList = [];
    expect(await getCurrentUser()).toBeNull();
  });
});

describe("proxy", () => {
  const location = async () => {
    const cookie = cookieList.map((c) => `${c.name}=${c.value}`).join("; ");
    const request = new NextRequest("http://app.test/dashboard", { headers: cookie ? { cookie } : {} });
    return (await updateSession(request)).headers.get("location");
  };

  it.each(UNAVAILABLE)("Auth no responde (%s): deja pasar", async (_name, response) => {
    auth = response;
    expect(await location()).toBeNull();
  });

  it.each(INVALID)("sesión %s: /login", async (_name, response) => {
    auth = response;
    expect(await location()).toBe("http://app.test/login");
  });

  it("sin cookie: /login, aunque Auth no responda", async () => {
    cookieList = [];
    auth = networkDown;
    expect(await location()).toBe("http://app.test/login");
  });
});
