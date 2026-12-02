import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// `npm test` no exige Supabase: la integración solo se incluye con `npm run test:integration`
// (que pasa `--dir tests/integration`).
const integration = process.argv.some((arg) => arg.replace(/\\/g, "/").includes("tests/integration"));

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
    include: [integration ? "**/*.test.ts" : "tests/unit/**/*.test.{ts,tsx}"],
    testTimeout: integration ? 30_000 : 5_000,
    hookTimeout: integration ? 60_000 : 10_000,
    exclude: ["tests/e2e/**", "node_modules/**"],
  },
});
