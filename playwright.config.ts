import { execSync } from "node:child_process";

import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://localhost:3000";

/*
 * Variables públicas de Supabase para el servidor de pruebas. En CI ya vienen
 * en el entorno; en local se obtienen de `supabase status` (sin leer .env*).
 */
function supabaseEnv(): Record<string, string> {
  let url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  let anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    const out = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const read = (name: string) => out.match(new RegExp(`^${name}="?([^"\\r\\n]*)"?`, "m"))?.[1];
    url ??= read("API_URL");
    anonKey ??= read("ANON_KEY");
  }
  if (!url || !anonKey) throw new Error("No se pudieron obtener API_URL/ANON_KEY de `supabase status`.");
  return { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey };
}

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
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
