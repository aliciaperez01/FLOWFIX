// @vitest-environment node
// Issue #87 · Integridad de las fotos (DATABASE §3 work_order_photos, ARCHITECTURE §4 «Fotos», DEPLOY §8).
// La subida normal por la acción ya la cubre tests/integration/work-order-photos.test.ts.
import { execSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";

import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

import { createInProgressOrder, localEnv, SEED, serviceClient, signIn } from "./helpers";

const BUCKET = "work-order-photos";
const SCRIPT = resolve(process.cwd(), "scripts/clean-photo-orphans.mjs");

let admin: SupabaseClient;
let tech1: SupabaseClient;

beforeAll(async () => {
  [admin, tech1] = await Promise.all([signIn("admin@flow.local"), signIn("tecnico1@flow.local")]);
});

async function putObject(path: string) {
  const { error } = await serviceClient()
    .storage.from(BUCKET)
    .upload(path, new Uint8Array([1, 2, 3]), { contentType: "image/webp" });
  expect(error).toBeNull();
}

async function exists(path: string): Promise<boolean> {
  const slash = path.lastIndexOf("/");
  const { data } = await serviceClient().storage.from(BUCKET).list(path.slice(0, slash));
  return (data ?? []).some((o) => o.name === path.slice(slash + 1));
}

/* Envejece objetos como postgres (no hay API para fijar created_at). */
function ageObjects(paths: string[]) {
  const container = execSync('docker ps --filter "name=supabase_db_" --format "{{.Names}}"', { encoding: "utf8" })
    .trim()
    .split(/\r?\n/)[0];
  const list = paths.map((p) => `'${p}'`).join(",");
  execSync(
    `docker exec ${container} psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "update storage.objects set created_at = now() - interval '2 hours' where bucket_id = '${BUCKET}' and name in (${list})"`,
    { stdio: ["ignore", "pipe", "pipe"] },
  );
}

function runScript(args: string[], withVars = true) {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.NEXT_PUBLIC_SUPABASE_URL;
  delete env.SUPABASE_SERVICE_ROLE_KEY;
  if (withVars) {
    const { url, serviceKey } = localEnv();
    env.NEXT_PUBLIC_SUPABASE_URL = url;
    env.SUPABASE_SERVICE_ROLE_KEY = serviceKey;
  }
  return spawnSync(process.execPath, [SCRIPT, ...args], { env, encoding: "utf8" });
}

describe("Issue #87 · criterios 1 y 2: la BD rechaza filas sin archivo y de más de 2 MB", () => {
  it("criterio 1: fila con storage_path sin objeto → PHOTO_FORBIDDEN (42501)", async () => {
    const id = await createInProgressOrder(admin, tech1);
    const photoId = randomUUID();
    const { error } = await tech1.from("work_order_photos").insert({
      id: photoId, work_order_id: id, technician_id: SEED.tech1,
      storage_path: `${id}/${photoId}.webp`, width: 1, height: 1, size_bytes: 1,
    });
    expect(error?.code).toBe("42501");
    expect(error?.message).toMatch(/PHOTO_FORBIDDEN/);
  });

  it("criterio 2: size_bytes > 2097152 rechazado aunque el objeto exista", async () => {
    const id = await createInProgressOrder(admin, tech1);
    const photoId = randomUUID();
    const path = `${id}/${photoId}.webp`;
    await putObject(path);
    const row = { id: photoId, work_order_id: id, technician_id: SEED.tech1, storage_path: path, width: 1, height: 1 };
    const { error } = await tech1.from("work_order_photos").insert({ ...row, size_bytes: 2097153 });
    expect(error?.code).toBe("23514");
    expect(error?.message).toMatch(/size_bytes/);
    // Control: el límite exacto sí entra (el objeto existe).
    expect((await tech1.from("work_order_photos").insert({ ...row, size_bytes: 2097152 })).error).toBeNull();
  });
});

describe("Issue #87 · criterio 3: scripts/clean-photo-orphans.mjs", () => {
  it("lista sin borrar; --delete borra solo huérfanos > 1 h; sin variables sale con 1", async () => {
    // Objeto con fila (envejecido), huérfano antiguo y huérfano reciente.
    const id = await createInProgressOrder(admin, tech1);
    const withRowId = randomUUID();
    const withRow = `${id}/${withRowId}.webp`;
    await putObject(withRow);
    expect(
      (await tech1.from("work_order_photos").insert({
        id: withRowId, work_order_id: id, technician_id: SEED.tech1, storage_path: withRow, width: 1, height: 1, size_bytes: 3,
      })).error,
    ).toBeNull();
    const folder = randomUUID();
    const oldOrphan = `${folder}/${randomUUID()}.webp`;
    const newOrphan = `${folder}/${randomUUID()}.webp`;
    await putObject(oldOrphan);
    await putObject(newOrphan);
    ageObjects([withRow, oldOrphan]);

    const dry = runScript([]);
    expect(dry.status, dry.stderr).toBe(0);
    expect(dry.stdout).toContain(oldOrphan);
    expect(dry.stdout).not.toContain(newOrphan);
    expect(dry.stdout).not.toContain(withRow);
    expect(await exists(oldOrphan)).toBe(true);

    const del = runScript(["--delete"]);
    expect(del.status, del.stderr).toBe(0);
    expect(await exists(oldOrphan)).toBe(false);
    expect(await exists(newOrphan)).toBe(true);
    expect(await exists(withRow)).toBe(true);

    const noVars = runScript([], false);
    expect(noVars.status).toBe(1);
    expect(noVars.stdout + noVars.stderr).not.toMatch(/eyJ|sb_secret/);
  });
});
