// Issue #99 · RN-13: función check_rate_limit y acceso a rate_limits (DATABASE §3, ARCHITECTURE §5.2).
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import { anonClient, serviceClient, signIn } from "./helpers";

const args = (key: string, consume = true, windowSeconds = 1) => ({
  p_key: key,
  p_limit: 1,
  p_window_seconds: windowSeconds,
  p_consume: consume,
});

describe("Issue #99 · check_rate_limit", () => {
  it("CA-3: pasada la ventana se puede volver a intentar", async () => {
    const svc = serviceClient();
    const key = `test:window:${randomUUID()}`;
    const first = await svc.rpc("check_rate_limit", args(key));
    expect(first.error).toBeNull();
    expect(first.data[0].limited).toBe(false);
    const second = await svc.rpc("check_rate_limit", args(key));
    expect(second.data[0].limited).toBe(true);
    expect(second.data[0].retry_after).toBeGreaterThanOrEqual(1);

    await new Promise((r) => setTimeout(r, 1_500));
    const peek = await svc.rpc("check_rate_limit", args(key, false));
    expect(peek.data[0].limited).toBe(false);
    const again = await svc.rpc("check_rate_limit", args(key));
    expect(again.data[0].limited).toBe(false);
  });

  it("CA-5: anon y authenticated no leen, escriben ni ejecutan", async () => {
    const svc = serviceClient();
    const key = `test:acl:${randomUUID()}`;
    await svc.rpc("check_rate_limit", args(key, true, 600));

    const clients = { anon: anonClient(), admin: await signIn("admin@flow.local"), tech: await signIn("tecnico1@flow.local") };
    for (const [name, client] of Object.entries(clients)) {
      const read = await client.from("rate_limits").select("key");
      expect(read.error, `${name} select`).not.toBeNull();
      const write = await client.from("rate_limits").insert({
        key: `test:x:${randomUUID()}`, count: 0, window_start: new Date().toISOString(),
        expires_at: new Date(Date.now() + 60_000).toISOString(),
      });
      expect(write.error, `${name} insert`).not.toBeNull();
      const del = await client.from("rate_limits").delete().eq("key", key);
      expect(del.error, `${name} delete`).not.toBeNull();
      const exec = await client.rpc("check_rate_limit", args(`test:x:${randomUUID()}`));
      expect(exec.error, `${name} rpc`).not.toBeNull();
    }
    // La fila del service_role sigue intacta.
    const row = await svc.from("rate_limits").select("count").eq("key", key).single();
    expect(row.data?.count).toBe(1);
  });
});

describe("Issue #99 · reserva y devolución del login (ARCHITECTURE §5.2)", () => {
  it("ráfaga de 15 reservas simultáneas con límite 5: exactamente 5 pasan (sin TOCTOU)", async () => {
    const svc = serviceClient();
    const key = `test:burst:${randomUUID()}`;
    const results = await Promise.all(
      Array.from({ length: 15 }, () =>
        svc.rpc("check_rate_limit", { p_key: key, p_limit: 5, p_window_seconds: 600, p_consume: true }),
      ),
    );
    for (const r of results) expect(r.error).toBeNull();
    expect(results.filter((r) => !r.data[0].limited)).toHaveLength(5);
  });

  it("release_rate_limit resta 1 y no baja de 0", async () => {
    const svc = serviceClient();
    const key = `test:release:${randomUUID()}`;
    const reserve = { p_key: key, p_limit: 5, p_window_seconds: 600, p_consume: true };
    await svc.rpc("check_rate_limit", reserve);
    await svc.rpc("check_rate_limit", reserve);
    expect((await svc.rpc("release_rate_limit", { p_key: key })).error).toBeNull();
    let row = await svc.from("rate_limits").select("count").eq("key", key).single();
    expect(row.data?.count).toBe(1);
    for (let i = 0; i < 3; i++) expect((await svc.rpc("release_rate_limit", { p_key: key })).error).toBeNull();
    row = await svc.from("rate_limits").select("count").eq("key", key).single();
    expect(row.data?.count).toBe(0);
    // Clave inexistente: no falla ni crea fila.
    const ghost = `test:release-ghost:${randomUUID()}`;
    expect((await svc.rpc("release_rate_limit", { p_key: ghost })).error).toBeNull();
    expect((await svc.from("rate_limits").select("key").eq("key", ghost)).data).toEqual([]);
  });

  it("release_rate_limit no toca ventanas caducadas", async () => {
    const svc = serviceClient();
    const key = `test:release-expired:${randomUUID()}`;
    const reserve = { p_key: key, p_limit: 5, p_window_seconds: 1, p_consume: true };
    await svc.rpc("check_rate_limit", reserve);
    await svc.rpc("check_rate_limit", reserve);
    await new Promise((r) => setTimeout(r, 1_500));
    expect((await svc.rpc("release_rate_limit", { p_key: key })).error).toBeNull();
    const row = await svc.from("rate_limits").select("count").eq("key", key).single();
    expect(row.data?.count).toBe(2);
  });

  it("anon y authenticated no pueden ejecutar release_rate_limit", async () => {
    const svc = serviceClient();
    const key = `test:release-acl:${randomUUID()}`;
    await svc.rpc("check_rate_limit", { p_key: key, p_limit: 5, p_window_seconds: 600, p_consume: true });
    const clients = { anon: anonClient(), admin: await signIn("admin@flow.local"), tech: await signIn("tecnico1@flow.local") };
    for (const [name, client] of Object.entries(clients)) {
      const exec = await client.rpc("release_rate_limit", { p_key: key });
      expect(exec.error, `${name} rpc`).not.toBeNull();
    }
    const row = await svc.from("rate_limits").select("count").eq("key", key).single();
    expect(row.data?.count).toBe(1);
  });
});
