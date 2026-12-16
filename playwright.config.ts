import { execSync } from "node:child_process";

import { defineConfig, devices } from "@playwright/test";

// PLAYWRIGHT_BASE_URL permite validar contra otro servidor ya arrancado (p. ej. `next start` con su entorno).
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

/*
 * Variables de Supabase para el servidor de pruebas (públicas y la clave de servidor). En CI ya vienen
 * en el entorno; en local se obtienen de `supabase status` (sin leer .env*).
 */
function supabaseEnv(): Record<string, string> {
  let url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  let anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) {
    const out = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const read = (name: string) => out.match(new RegExp(`^${name}="?([^"\\r\\n]*)"?`, "m"))?.[1];
    url ??= read("API_URL");
    anonKey ??= read("ANON_KEY");
    serviceKey ??= read("SERVICE_ROLE_KEY") ?? read("SECRET_KEY");
  }
  if (!url || !anonKey || !serviceKey) {
    throw new Error("No se pudieron obtener API_URL/ANON_KEY/SERVICE_ROLE_KEY de `supabase status`.");
  }
  // La clave de administrador solo va al servidor de pruebas, sin prefijo NEXT_PUBLIC_ (Issue #19).
  return { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: serviceKey };
}

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  // Al terminar, la BD local vuelve al seed (Issue #39; se omite en CI y con PLAYWRIGHT_BASE_URL).
  globalTeardown: "./tests/e2e/global-teardown.ts",
  // Issue #99: rate_limits vacío al empezar (además, beforeAll en los specs que consumen contadores).
  globalSetup: "./tests/e2e/rate-limits.ts",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run dev",
    url: `${baseURL}/login`,
    reuseExistingServer: true,
    timeout: 120_000,
    env: supabaseEnv(),
  },
});
