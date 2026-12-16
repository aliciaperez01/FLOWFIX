import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// `npm test` no exige Supabase: la integración solo se incluye con `npm run test:integration`
// (que pasa `--dir tests/integration`).
const integration = process.argv.some((arg) => arg.replace(/\\/g, "/").includes("tests/integration"));

const dashboardTest = "tests/integration/dashboard.test.ts";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // `server-only` lo resuelve Next con un alias; en Vitest (entorno de servidor) es el módulo vacío.
      "server-only": fileURLToPath(new URL("./node_modules/next/dist/compiled/server-only/empty.js", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    // En integración, cada proyecto define su include (los arrays se concatenan con extends).
    include: integration ? [] : ["tests/unit/**/*.test.{ts,tsx}"],
    testTimeout: integration ? 30_000 : 5_000,
    hookTimeout: integration ? 60_000 : 10_000,
    exclude: ["tests/e2e/**", "node_modules/**"],
    ...(integration && {
      // Al terminar, la BD local vuelve al seed (Issue #39).
      globalSetup: ["tests/integration/global-teardown.ts"],
      // Vacía rate_limits antes de cada fichero (Issue #99; todo llega desde 127.0.0.1).
      setupFiles: ["tests/integration/setup.ts"],
      // dashboard.test.ts compara recuentos globales: corre solo, después del resto (en paralelo).
      projects: [
        {
          extends: true,
          test: {
            name: "integration",
            include: ["tests/integration/**/*.test.ts"],
            exclude: [dashboardTest],
            sequence: { groupOrder: 0 },
          },
        },
        {
          extends: true,
          test: { name: "integration-dashboard", include: [dashboardTest], sequence: { groupOrder: 1 } },
        },
      ],
    }),
  },
});
