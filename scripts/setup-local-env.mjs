#!/usr/bin/env node
/*
 * Genera el archivo de entorno local de desarrollo a partir de
 * `npx supabase status -o env` (Supabase local en marcha). Escribe las dos
 * variables públicas que usa la app y la clave de administrador (solo servidor,
 * sin prefijo NEXT_PUBLIC_). No imprime sus valores ni la salida de status.
 * En Windows añade al PATH del subproceso las rutas de Docker Desktop que existan
 * (Git Bash no siempre las incluye).
 * Uso: npm run setup:env
 */
import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { delimiter, join, resolve } from "node:path";

const TARGET_NAME = ".env.local";

function fail(message, fix) {
  console.error(message);
  if (fix) console.error(`Solución: ${fix}`);
  process.exit(1);
}

// PATH del subproceso con las rutas conocidas de Docker Desktop (si existen).
const dockerDirs = [
  process.env.LOCALAPPDATA &&
    join(process.env.LOCALAPPDATA, "Programs", "DockerDesktop", "resources", "bin"),
  process.env.ProgramFiles && join(process.env.ProgramFiles, "Docker", "Docker", "resources", "bin"),
].filter((dir) => dir && existsSync(dir));

const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
const env = { ...process.env };
env[pathKey] = [env[pathKey], ...dockerDirs].filter(Boolean).join(delimiter);

// 1) ¿Existe docker? 2) ¿Responde el daemon?
const docker = spawnSync("docker", ["info", "--format", "{{.ServerVersion}}"], {
  env,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
});
if (docker.error) {
  fail(
    "Docker no encontrado: no está en el PATH ni en las rutas de Docker Desktop.",
    "instala Docker Desktop (https://docs.docker.com/desktop/) o añade su carpeta resources/bin al PATH.",
  );
}
if (docker.status !== 0) {
  fail(
    "Docker no responde: el daemon no está arrancado.",
    "abre Docker Desktop, espera a que esté en marcha y repite `npm run setup:env`.",
  );
}

// 3) ¿Está Supabase en marcha? (stdout/stderr nunca se imprimen: contienen claves)
const status = spawnSync("npx supabase status -o env", {
  env,
  shell: true,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
});
if (status.status !== 0) {
  if (/not running|no such container|supabase start/i.test(status.stderr ?? "")) {
    fail("Supabase local está parado.", "npx supabase start");
  }
  fail(
    "No se pudo leer `supabase status` (error no reconocido).",
    "ejecuta `npx supabase status` para ver el detalle.",
  );
}

const vars = {};
for (const line of status.stdout.split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
  if (m) vars[m[1]] = m[2];
}

const url = vars.API_URL;
const anonKey = vars.ANON_KEY ?? vars.PUBLISHABLE_KEY;
const serviceRoleKey = vars.SERVICE_ROLE_KEY ?? vars.SECRET_KEY;
if (!url || !anonKey || !serviceRoleKey) {
  fail("`supabase status` no devolvió API_URL, ANON_KEY y SERVICE_ROLE_KEY.", "npx supabase start");
}

const target = resolve(process.cwd(), TARGET_NAME);
writeFileSync(
  target,
  "# Generado por scripts/setup-local-env.mjs (Supabase local). No versionar.\n" +
    `NEXT_PUBLIC_SUPABASE_URL=${url}\n` +
    `NEXT_PUBLIC_SUPABASE_ANON_KEY=${anonKey}\n` +
    "# Solo servidor (src/lib/supabase/admin.ts). Nunca con prefijo NEXT_PUBLIC_.\n" +
    `SUPABASE_SERVICE_ROLE_KEY=${serviceRoleKey}\n`,
  { encoding: "utf8" },
);
console.log(
  `Escrito ${target} con NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY.`,
);
