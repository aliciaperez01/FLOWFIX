// Turno entre procesos para el login con TOTP (Issue #121): con varios archivos en paralelo, los
// challenges simultáneos del mismo usuario dan deadlock en Supabase Auth (40P01).
import { createHash, randomUUID } from "node:crypto";
import { readFile, stat, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const STALE_MS = 15_000; // el login + MFA dura < 1 s: un lock más viejo es de un proceso muerto
const MAX_WAIT_MS = 45_000; // por debajo del hookTimeout (60 s), para fallar con un mensaje claro

/** Ejecuta `fn` sin que otro proceso haga a la vez el login con TOTP del mismo usuario. */
export async function withTotpLock<T>(email: string, fn: () => Promise<T>): Promise<T> {
  const user = createHash("sha256").update(email).digest("hex").slice(0, 12);
  const path = join(tmpdir(), `flowfix-totp-${user}.lock`);
  const owner = randomUUID();
  const startedAt = Date.now();
  for (;;) {
    try {
      await writeFile(path, owner, { flag: "wx" });
      break;
    } catch (e) {
      // EPERM/EACCES: en Windows, el archivo se está borrando en ese momento.
      if (!["EEXIST", "EPERM", "EACCES"].includes((e as NodeJS.ErrnoException).code ?? "")) throw e;
    }
    const age = await stat(path).then((s) => Date.now() - s.mtimeMs, () => 0);
    if (age > STALE_MS) await unlink(path).catch(() => {});
    if (Date.now() - startedAt > MAX_WAIT_MS) throw new Error(`login con TOTP: lock ocupado (${path})`);
    await new Promise((r) => setTimeout(r, 25 + Math.random() * 50));
  }
  try {
    return await fn();
  } finally {
    // Solo si sigue siendo nuestro (pudo caducar y tomarlo otro proceso).
    if ((await readFile(path, "utf8").catch(() => "")) === owner) await unlink(path).catch(() => {});
  }
}
