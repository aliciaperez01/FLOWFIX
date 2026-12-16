// Issue #99 · RN-13 límite de peticiones (ARCHITECTURE §5.2). Las RPC `check_rate_limit` y
// `release_rate_limit` se sustituyen por un contador en memoria con su misma semántica; las
// funciones SQL reales se prueban en tests/integration/rate-limits.test.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";

/* --- Contador en memoria (misma semántica que check_rate_limit) --- */
const counters = new Map<string, number>();
let rpcFails = false;
let releaseFails = false;
const rpc = vi.fn(async (fn: string, args: { p_key: string; p_limit: number; p_consume: boolean }) => {
  if (rpcFails) return { data: null, error: { message: "connection refused", code: "08006" } };
  if (fn === "release_rate_limit") {
    if (releaseFails) return { data: null, error: { message: "connection refused", code: "08006" } };
    const current = counters.get(args.p_key);
    if (current !== undefined) counters.set(args.p_key, Math.max(current - 1, 0));
    return { data: null, error: null };
  }
  if (fn !== "check_rate_limit") throw new Error(`RPC inesperada: ${fn}`);
  const prev = counters.get(args.p_key) ?? 0;
  const count = args.p_consume ? Math.min(prev + 1, args.p_limit + 1) : prev;
  counters.set(args.p_key, count);
  const limited = args.p_consume ? count > args.p_limit : count >= args.p_limit;
  return { data: [{ limited, retry_after: limited ? 600 : 0 }], error: null };
});

/* --- Mocks de Next y Supabase --- */
let forwardedFor: string | null = "203.0.113.7, 10.0.0.1";
vi.mock("next/headers", () => ({
  headers: async () => ({ get: (name: string) => (name === "x-forwarded-for" ? forwardedFor : null) }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const signInWithPassword = vi.fn(async () => ({
  data: { user: null },
  error: { name: "AuthApiError", code: "invalid_credentials", message: "Invalid login credentials" },
}));
const createUser = vi.fn(async () => ({ data: { user: null }, error: { code: "unexpected_failure" } }));
const processPhoto = vi.fn(async () => ({ ok: false, reason: "not_image" }));
const logServerError = vi.fn();

/* Consulta encadenable de PostgREST para checkOrder (orden en curso del técnico, 0 fotos). */
function query(result: unknown) {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq"]) q[m] = () => q;
  q.maybeSingle = async () => result;
  q.then = (resolve: (v: unknown) => unknown) => resolve(result);
  return q;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { signInWithPassword },
    rpc: async () => ({ data: "tech-1", error: null }),
    from: (table: string) =>
      table === "work_orders"
        ? query({ data: { status: "in_progress", technician_id: "tech-1" } })
        : table === "profiles"
          ? query({ data: { role: "admin", is_active: true }, error: null })
          : query({ count: 0 }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ rpc, auth: { admin: { createUser } } }),
}));
vi.mock("@/lib/errors/log", () => ({ logServerError }));
vi.mock("@/lib/auth/session", () => ({ requireRole: async () => ({ id: "user-1" }) }));
vi.mock("@/lib/photos/process", () => ({ processPhoto }));

const { signIn } = await import("@/lib/auth/actions");
const { uploadWorkOrderPhotoAction } = await import("@/lib/photos/actions");
const { createUserAction } = await import("@/lib/users/actions");

const TOO_MANY = "Demasiados intentos. Espera unos minutos.";
const IDLE = { error: null, email: "" };

function loginForm(email: string, password = "mala") {
  const fd = new FormData();
  fd.set("email", email);
  fd.set("password", password);
  return fd;
}

function photoForm() {
  const fd = new FormData();
  fd.set("work_order_id", "00000000-0000-4000-d000-000000000004");
  fd.set("photo", new File([new Uint8Array([1, 2, 3])], "a.jpg", { type: "image/jpeg" }));
  return fd;
}

function userForm(i: number) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({
    full_name: `Usuario ${i}`,
    email: `u${i}@flow.local`,
    role: "admin",
    password: "temporal-123",
    phone: "",
    specialty: "",
  }))
    fd.set(k, v);
  return fd;
}

beforeEach(() => {
  counters.clear();
  rpcFails = false;
  releaseFails = false;
  forwardedFor = "203.0.113.7, 10.0.0.1";
  vi.clearAllMocks();
});

describe("Issue #99 · RN-13 login", () => {
  it("CA-1: el 6.º fallo mismo email+IP se bloquea sin llamar a Supabase; otros emails siguen hasta 20 por IP", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await signIn(IDLE, loginForm("victima@flow.local"))).error).toMatch(/incorrect/);
    }
    expect((await signIn(IDLE, loginForm("victima@flow.local"))).error).toBe(TOO_MANY);
    expect(signInWithPassword).toHaveBeenCalledTimes(5);

    // Otra IP: 20 fallos con cuatro emails distintos (5 cada uno) llegan a Supabase.
    forwardedFor = "198.51.100.20";
    for (const n of [1, 2, 3, 4]) {
      for (let i = 0; i < 5; i++) {
        expect((await signIn(IDLE, loginForm(`otro${n}@flow.local`))).error).toMatch(/incorrect/);
      }
    }
    expect(signInWithPassword).toHaveBeenCalledTimes(25);
    // El 21.º desde esa IP, con un email nuevo, se corta.
    expect((await signIn(IDLE, loginForm("nuevo@flow.local"))).error).toBe(TOO_MANY);
    expect(signInWithPassword).toHaveBeenCalledTimes(25);

    // Otra IP (primer valor de x-forwarded-for) con un email nuevo no está bloqueada.
    forwardedFor = "198.51.100.9, 10.0.0.1";
    expect((await signIn(IDLE, loginForm("nuevo@flow.local"))).error).toMatch(/incorrect/);
    expect(signInWithPassword).toHaveBeenCalledTimes(26);
  });

  it("un intento bloqueado no se devuelve: cuenta en el contador por IP", async () => {
    // 5 fallos + 1 bloqueado de la víctima = 6 reservas por IP; quedan 14 hasta 20.
    for (let i = 0; i < 6; i++) await signIn(IDLE, loginForm("victima@flow.local"));
    for (let i = 0; i < 14; i++) {
      expect((await signIn(IDLE, loginForm(`e${i}@flow.local`))).error).toMatch(/incorrect/);
    }
    expect((await signIn(IDLE, loginForm("ultimo@flow.local"))).error).toBe(TOO_MANY);
    expect(signInWithPassword).toHaveBeenCalledTimes(19);
  });

  it("un login correcto devuelve la reserva: no cuenta como fallo", async () => {
    for (let i = 0; i < 4; i++) await signIn(IDLE, loginForm("admin@flow.local"));
    for (let i = 0; i < 3; i++) {
      signInWithPassword.mockResolvedValueOnce({ data: { user: { id: "user-1", factors: [{ factor_type: "totp", status: "verified" }] } }, error: null } as never);
      await expect(signIn(IDLE, loginForm("admin@flow.local", "flow-dev-123"))).rejects.toThrow("REDIRECT /mfa/verify");
    }
    const releases = rpc.mock.calls.filter(([fn]) => fn === "release_rate_limit");
    expect(releases).toHaveLength(9); // tres contadores × tres logins correctos
    // Con 4 fallos y 3 aciertos, el 5.º fallo aún llega a Auth; el 6.º se bloquea.
    expect((await signIn(IDLE, loginForm("admin@flow.local"))).error).toMatch(/incorrect/);
    expect((await signIn(IDLE, loginForm("admin@flow.local"))).error).toBe(TOO_MANY);
  });

  it("un fallo de red de Auth devuelve la reserva; credenciales malas no", async () => {
    await signIn(IDLE, loginForm("admin@flow.local"));
    expect(rpc.mock.calls.filter(([fn]) => fn === "release_rate_limit")).toHaveLength(0);

    for (let i = 0; i < 10; i++) {
      signInWithPassword.mockResolvedValueOnce({
        data: { user: null },
        error: { name: "AuthRetryableFetchError", code: "", message: "fetch failed" },
      } as never);
      expect((await signIn(IDLE, loginForm("admin@flow.local"))).error).toMatch(/incorrect/);
    }
    expect(rpc.mock.calls.filter(([fn]) => fn === "release_rate_limit")).toHaveLength(30);
    // Solo cuenta el fallo de credenciales: quedan 4 fallos antes del bloqueo.
    for (let i = 0; i < 4; i++) {
      expect((await signIn(IDLE, loginForm("admin@flow.local"))).error).toMatch(/incorrect/);
    }
    expect((await signIn(IDLE, loginForm("admin@flow.local"))).error).toBe(TOO_MANY);
  });

  it("si la devolución falla, el login correcto sigue y se registra sin datos en claro", async () => {
    releaseFails = true;
    signInWithPassword.mockResolvedValueOnce({ data: { user: { id: "user-1", factors: [{ factor_type: "totp", status: "verified" }] } }, error: null } as never);
    await expect(signIn(IDLE, loginForm("admin@flow.local", "flow-dev-123"))).rejects.toThrow("REDIRECT /mfa/verify");
    const logged = JSON.stringify(logServerError.mock.calls);
    expect(logged).toContain("rate_limit.release");
    expect(logged).not.toMatch(/flow\.local|203\.0\.113\.7|flow-dev-123/);
  });

  it("CA-2: el mensaje de bloqueo es idéntico exista o no el email, y el registro no lleva email ni IP", async () => {
    const messages: (string | null)[] = [];
    for (const email of ["admin@flow.local", "no-existe@flow.local"]) {
      for (let i = 0; i < 5; i++) await signIn(IDLE, loginForm(email));
      messages.push((await signIn(IDLE, loginForm(email))).error);
    }
    expect(messages).toEqual([TOO_MANY, TOO_MANY]);
    const logged = JSON.stringify(logServerError.mock.calls);
    expect(logged).toContain("login:email-ip");
    expect(logged).not.toMatch(/flow\.local|203\.0\.113\.7|mala/);
    // Claves enviadas a la BD con hash, nunca en claro.
    expect(JSON.stringify(rpc.mock.calls)).not.toMatch(/flow\.local|203\.0\.113\.7/);
  });

  it("fallo cerrado: si la RPC falla no se llama a Supabase Auth", async () => {
    rpcFails = true;
    const res = await signIn(IDLE, loginForm("admin@flow.local", "flow-dev-123"));
    expect(res.error).toMatch(/incorrect/);
    expect(signInWithPassword).not.toHaveBeenCalled();
  });
});

describe("Issue #99 · RN-13 fotos y altas", () => {
  it("CA-4: la 11.ª foto en 10 min y el 11.º alta en 1 h se rechazan con mensaje claro sin procesar", async () => {
    for (let i = 0; i < 10; i++) await uploadWorkOrderPhotoAction({ status: "idle", message: null }, photoForm());
    expect(processPhoto).toHaveBeenCalledTimes(10);
    const photo = await uploadWorkOrderPhotoAction({ status: "idle", message: null }, photoForm());
    expect(photo).toEqual({ status: "error", message: expect.stringMatching(/demasiadas fotos.*Espera \d+ min/) });
    expect(processPhoto).toHaveBeenCalledTimes(10);

    const idle = { status: "idle" as const, message: null, fieldErrors: {}, values: {} };
    for (let i = 0; i < 10; i++) await createUserAction(idle, userForm(i));
    expect(createUser).toHaveBeenCalledTimes(10);
    const user = await createUserAction(idle, userForm(11));
    expect(user.status).toBe("error");
    expect(user.message).toMatch(/demasiados usuarios.*Espera \d+ min/);
    expect(createUser).toHaveBeenCalledTimes(10);
  });

  it("fallo cerrado: si la RPC falla no se procesa la foto ni se crea el usuario", async () => {
    rpcFails = true;
    const photo = await uploadWorkOrderPhotoAction({ status: "idle", message: null }, photoForm());
    expect(photo.status).toBe("error");
    expect(processPhoto).not.toHaveBeenCalled();
    const user = await createUserAction({ status: "idle", message: null, fieldErrors: {}, values: {} }, userForm(1));
    expect(user.status).toBe("error");
    expect(createUser).not.toHaveBeenCalled();
  });
});
