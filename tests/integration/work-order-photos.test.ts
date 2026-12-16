// @vitest-environment node
// Issue #69 · Fotos de la intervención (SPEC F-OT-8, RN-11; ARCHITECTURE §4 «Fotos — defensa en profundidad»).
// Server Actions y consulta reales con sesiones de Supabase local y Storage local. Solo se sustituyen las
// piezas de Next que exigen petición. Validación de bytes/EXIF sin BD: tests/unit/work-order-photos.test.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { anonClient, createInProgressOrder, isoAgo, localEnv, SEED, serviceClient, signIn } from "./helpers";

const session: { client?: SupabaseClient } = {};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

// El cliente admin (Storage) lee el entorno del proceso; se toma de `supabase status` (sin .env*).
const env = localEnv();
process.env.NEXT_PUBLIC_SUPABASE_URL = env.url;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = env.anonKey;
process.env.SUPABASE_SERVICE_ROLE_KEY = env.serviceKey;

const { uploadWorkOrderPhotoAction, deleteWorkOrderPhotoAction } = await import("@/lib/photos/actions");
const { listWorkOrderPhotos } = await import("@/lib/photos/queries");
const { PHOTO_ERRORS } = await import("@/lib/photos/errors");

const BUCKET = "work-order-photos";
const idle = { status: "idle" as const, message: null };

let admin: SupabaseClient;
let tech1: SupabaseClient;
let tech2: SupabaseClient;
let jpegBytes: Buffer;
let gpsJpeg: Buffer;

const as = (client: SupabaseClient) => {
  session.client = client;
};

function photoForm(orderId: string, bytes: Uint8Array<ArrayBuffer>, name = "foto.jpg", type = "image/jpeg"): FormData {
  const fd = new FormData();
  fd.set("work_order_id", orderId);
  fd.set("photo", new File([bytes], name, { type }));
  return fd;
}

async function upload(client: SupabaseClient, orderId: string, bytes: Uint8Array<ArrayBuffer> = new Uint8Array(jpegBytes)) {
  as(client);
  return uploadWorkOrderPhotoAction(idle, photoForm(orderId, bytes));
}

async function photoRows(orderId: string) {
  const { data } = await serviceClient().from("work_order_photos").select("id, storage_path").eq("work_order_id", orderId);
  return data ?? [];
}

beforeAll(async () => {
  [admin, tech1, tech2] = await Promise.all([
    signIn("admin@flow.local"),
    signIn("tecnico1@flow.local"),
    signIn("tecnico2@flow.local"),
  ]);
  jpegBytes = await sharp({ create: { width: 320, height: 240, channels: 3, background: "#4f646f" } }).jpeg().toBuffer();
  gpsJpeg = await sharp({ create: { width: 320, height: 240, channels: 3, background: "#b7adcf" } })
    .withExif({ IFD0: { Make: "FlowFixTestCam" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "37/1 23/1 0/1" } })
    .jpeg()
    .toBuffer();
});

describe("Issue #69 · criterio 1: rechazos en Server Action, RLS y trigger (RN-11)", () => {
  it("3 fotos aceptadas; la 4.ª se rechaza en la acción y en la BD (insert directo)", async () => {
    const id = await createInProgressOrder(admin, tech1);
    for (let i = 0; i < 3; i++) expect((await upload(tech1, id)).status).toBe("success");
    const res = await upload(tech1, id);
    expect(res).toEqual({ status: "error", message: PHOTO_ERRORS.limit });
    expect(await photoRows(id)).toHaveLength(3);

    // Saltándose la acción: fila directa con la sesión del técnico → trigger PHOTO_LIMIT.
    // Desde #87 la fila exige objeto en el bucket: se sube antes para llegar a la comprobación del límite.
    const photoId = crypto.randomUUID();
    await serviceClient().storage.from(BUCKET).upload(`${id}/${photoId}.webp`, new Uint8Array([1, 2, 3]), { contentType: "image/webp" }).then(({ error: e }) => expect(e).toBeNull());
    const { error } = await tech1.from("work_order_photos").insert({
      id: photoId, work_order_id: id, technician_id: SEED.tech1,
      storage_path: `${id}/${photoId}.webp`, width: 1, height: 1, size_bytes: 1,
    });
    expect(error?.message).toMatch(/PHOTO_LIMIT/);
  });

  it("archivo no imagen y > 4 MB se rechazan en la acción sin crear fila ni objeto", async () => {
    const id = await createInProgressOrder(admin, tech1);
    expect(await upload(tech1, id, new TextEncoder().encode("<svg><script>alert(1)</script></svg>")))
      .toEqual({ status: "error", message: PHOTO_ERRORS.notImage });
    const big = new Uint8Array(4 * 1024 * 1024 + 1);
    big.set([0xff, 0xd8, 0xff]);
    expect(await upload(tech1, id, big)).toEqual({ status: "error", message: PHOTO_ERRORS.tooLarge });
    expect(await photoRows(id)).toHaveLength(0);
    const { data: objects } = await serviceClient().storage.from(BUCKET).list(id);
    expect(objects ?? []).toHaveLength(0);
  });

  it("orden ajena: otro técnico no sube, no borra ni inserta fila", async () => {
    const id = await createInProgressOrder(admin, tech1);
    expect((await upload(tech1, id)).status).toBe("success");
    const [photo] = await photoRows(id);

    expect(await upload(tech2, id)).toEqual({ status: "error", message: PHOTO_ERRORS.notAssigned });
    const del = new FormData();
    del.set("photo_id", photo.id);
    as(tech2);
    expect((await deleteWorkOrderPhotoAction(idle, del)).status).toBe("error");
    const forged = crypto.randomUUID();
    const { error } = await tech2.from("work_order_photos").insert({
      id: forged, work_order_id: id, technician_id: SEED.tech2,
      storage_path: `${id}/${forged}.webp`, width: 1, height: 1, size_bytes: 1,
    });
    expect(error).not.toBeNull();
    expect(await photoRows(id)).toHaveLength(1);
  });

  it("orden completada o cancelada: fotos bloqueadas (ni subir ni quitar)", async () => {
    const done = await createInProgressOrder(admin, tech1);
    expect((await upload(tech1, done)).status).toBe("success");
    const [photo] = await photoRows(done);
    const { error: completeError } = await tech1
      .from("work_orders")
      .update({ status: "completed", completed_at: isoAgo(0), resolution_notes: "Hecho" })
      .eq("id", done);
    expect(completeError).toBeNull();
    expect(await upload(tech1, done)).toEqual({ status: "error", message: PHOTO_ERRORS.locked });
    const del = new FormData();
    del.set("photo_id", photo.id);
    as(tech1);
    expect((await deleteWorkOrderPhotoAction(idle, del)).message).toBe(PHOTO_ERRORS.locked);
    expect(await photoRows(done)).toHaveLength(1);

    const cancelled = await createInProgressOrder(admin, tech1);
    await admin.rpc("cancel_work_order", { p_id: cancelled }).throwOnError();
    expect(await upload(tech1, cancelled)).toEqual({ status: "error", message: PHOTO_ERRORS.locked });
  });

  it("admin subiendo: la acción lo expulsa por rol y la BD rechaza su fila", async () => {
    const id = await createInProgressOrder(admin, tech1);
    await expect(upload(admin, id)).rejects.toThrow(/REDIRECT:/);
    const forged = crypto.randomUUID();
    const { error } = await admin.from("work_order_photos").insert({
      id: forged, work_order_id: id, technician_id: SEED.tech1,
      storage_path: `${id}/${forged}.webp`, width: 1, height: 1, size_bytes: 1,
    });
    expect(error).not.toBeNull();
    expect(await photoRows(id)).toHaveLength(0);
  });
});

describe("Issue #69 · criterios 2 y 3: objeto sin EXIF, bucket privado y URL firmadas", () => {
  let orderId: string;
  let path: string;

  beforeAll(async () => {
    orderId = await createInProgressOrder(admin, tech1);
    expect((await upload(tech1, orderId, new Uint8Array(gpsJpeg))).status).toBe("success");
    [{ storage_path: path }] = await photoRows(orderId);
  });

  it("criterio 2: el objeto guardado es WebP sin EXIF/GPS y la ruta la genera el servidor", async () => {
    expect(path).toMatch(new RegExp(`^${orderId}/[0-9a-f-]{36}\\.webp$`));
    const { data, error } = await serviceClient().storage.from(BUCKET).download(path);
    expect(error).toBeNull();
    const bytes = Buffer.from(await data!.arrayBuffer());
    const meta = await sharp(bytes).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
    expect(bytes.includes("FlowFixTestCam")).toBe(false);
  });

  it("criterio 3: sin acceso directo al bucket con la clave anon ni con sesión de técnico", async () => {
    for (const client of [anonClient(), tech1, tech2]) {
      const bucket = client.storage.from(BUCKET);
      expect((await bucket.download(path)).error, "descarga").not.toBeNull();
      expect((await bucket.createSignedUrl(path, 60)).error, "firmar").not.toBeNull();
      const { data: listed } = await bucket.list(orderId);
      expect(listed ?? [], "listar").toHaveLength(0);
      const put = await bucket.upload(`${orderId}/${crypto.randomUUID()}.webp`, new Uint8Array([1, 2, 3]), { contentType: "image/webp" });
      expect(put.error, "subir").not.toBeNull();
      expect((await bucket.remove([path])).data ?? [], "borrar").toHaveLength(0);
    }
    // URL pública: el bucket no es público.
    const publicUrl = anonClient().storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    expect((await fetch(publicUrl)).ok).toBe(false);
    // El objeto sigue ahí.
    expect((await serviceClient().storage.from(BUCKET).download(path)).error).toBeNull();
  });

  it("criterio 3: URL firmadas de 5 min solo para quien ve la orden; caducan", async () => {
    as(tech1);
    const [photo] = await listWorkOrderPhotos(orderId);
    expect(photo.url).toBeTruthy();
    const res = await fetch(photo.url!);
    expect(res.status).toBe(200);
    const token = new URL(photo.url!).searchParams.get("token")!;
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    expect(claims.exp - claims.iat).toBe(300);

    as(admin);
    expect(await listWorkOrderPhotos(orderId)).toHaveLength(1); // galería del admin
    as(tech2);
    expect(await listWorkOrderPhotos(orderId)).toEqual([]); // RLS: orden ajena

    // Caducidad: misma firma con 1 s.
    const { data } = await serviceClient().storage.from(BUCKET).createSignedUrl(path, 1);
    await new Promise((r) => setTimeout(r, 2500));
    expect((await fetch(data!.signedUrl)).ok).toBe(false);
  });
});
