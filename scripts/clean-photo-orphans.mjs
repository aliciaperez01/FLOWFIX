#!/usr/bin/env node
/*
 * Mantenimiento de fotos (Issue #87, H-04): busca objetos del bucket
 * `work-order-photos` sin fila en `work_order_photos` y con más de 1 h de
 * antigüedad (la subida y el insert no son atómicos; una subida en curso es
 * reciente y no se toca). Sin `--delete` solo lista; con `--delete` los borra.
 * Variables (del entorno, no lee archivos): NEXT_PUBLIC_SUPABASE_URL y
 * SUPABASE_SERVICE_ROLE_KEY. No imprime sus valores.
 * Uso: node scripts/clean-photo-orphans.mjs [--delete]
 */
import { createClient } from "@supabase/supabase-js";

const BUCKET = "work-order-photos";
const MIN_AGE_MS = 60 * 60 * 1000;
const PAGE = 1000;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno.");
  process.exit(1);
}

const shouldDelete = process.argv.includes("--delete");
const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

function fail(step, error) {
  console.error(`Error al ${step}: ${error.message ?? error}`);
  process.exit(1);
}

/* Lista recursiva: las carpetas llegan sin id. */
async function listObjects(prefix = "") {
  const objects = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .list(prefix, { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) fail("listar el bucket", error);
    for (const item of data) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) objects.push(...(await listObjects(path)));
      else objects.push({ path, createdAt: item.created_at });
    }
    if (data.length < PAGE) break;
  }
  return objects;
}

async function listPhotoPaths() {
  const paths = new Set();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("work_order_photos")
      .select("storage_path")
      .order("storage_path")
      .range(from, from + PAGE - 1);
    if (error) fail("leer work_order_photos", error);
    for (const row of data) paths.add(row.storage_path);
    if (data.length < PAGE) break;
  }
  return paths;
}

const [objects, photoPaths] = await Promise.all([listObjects(), listPhotoPaths()]);
const cutoff = Date.now() - MIN_AGE_MS;
const orphans = objects.filter(
  (o) => !photoPaths.has(o.path) && o.createdAt && new Date(o.createdAt).getTime() < cutoff,
);

console.log(`Objetos en ${BUCKET}: ${objects.length} · filas: ${photoPaths.size} · huérfanos (> 1 h): ${orphans.length}`);
for (const o of orphans) console.log(`  ${o.path}  (${o.createdAt})`);

if (orphans.length === 0) process.exit(0);
if (!shouldDelete) {
  console.log("Solo listado. Para borrarlos: node scripts/clean-photo-orphans.mjs --delete");
  process.exit(0);
}

for (let i = 0; i < orphans.length; i += PAGE) {
  const batch = orphans.slice(i, i + PAGE).map((o) => o.path);
  const { error } = await supabase.storage.from(BUCKET).remove(batch);
  if (error) fail("borrar huérfanos", error);
}
console.log(`Borrados: ${orphans.length}`);
process.exit(0);
