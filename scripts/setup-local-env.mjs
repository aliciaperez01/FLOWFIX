#!/usr/bin/env node
/*
 * Genera el archivo de entorno local de desarrollo a partir de
 * `npx supabase status -o env` (Supabase local en marcha). Solo escribe las dos
 * variables públicas que usa la app y no imprime sus valores.
 * Uso: npm run setup:env
 */
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const TARGET_NAME = ".env.local";

let out;
try {
  out = execSync("npx supabase status -o env", {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
} catch {
  console.error("No se pudo leer `supabase status`. ¿Está Supabase local en marcha? (npx supabase start)");
  process.exit(1);
}

const vars = {};
for (const line of out.split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
  if (m) vars[m[1]] = m[2];
}

const url = vars.API_URL;
const anonKey = vars.ANON_KEY ?? vars.PUBLISHABLE_KEY;
if (!url || !anonKey) {
  console.error("`supabase status` no devolvió API_URL y ANON_KEY.");
  process.exit(1);
}

const target = resolve(process.cwd(), TARGET_NAME);
writeFileSync(
  target,
  "# Generado por scripts/setup-local-env.mjs (Supabase local). No versionar.\n" +
    `NEXT_PUBLIC_SUPABASE_URL=${url}\n` +
    `NEXT_PUBLIC_SUPABASE_ANON_KEY=${anonKey}\n`,
  { encoding: "utf8" },
);
console.log(`Escrito ${target} con NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY.`);
