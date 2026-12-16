import { expect, test, type Page } from "@playwright/test";
import { passMfa } from "./helpers";
import sharp from "sharp";

import { createInProgressOrder, signIn } from "../integration/helpers";
import { resetRateLimits } from "./rate-limits";

/*
 * Issue #69 — Fotos de la intervención (F-OT-8, RN-11). Flujo crítico con navegador: el técnico hace
 * una foto (input con capture="environment", reducción en el cliente) en su orden en curso y el admin
 * la ve en una galería de solo lectura. Reglas y seguridad: tests/unit y tests/integration work-order-photos.
 */

// Issue #99: contadores de RN-13 a cero antes del spec.
test.beforeAll(resetRateLimits);

const PASSWORD = "flow-dev-123";

async function login(page: Page, email: string, home: RegExp) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
  await expect(page).toHaveURL(home);
}

test("#69 el técnico añade una foto a su orden en curso y el admin la ve en solo lectura", async ({ page, browser }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  const id = await createInProgressOrder(await signIn("admin@flow.local"), await signIn("tecnico1@flow.local"));
  const jpeg = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#4f646f" } }).jpeg().toBuffer();

  await login(page, "tecnico1@flow.local", /\/my-orders$/);
  await page.goto(`/my-orders/${id}`);
  const photos = page.getByRole("region", { name: /^Fotos/ });
  await expect(photos).toContainText("0 de 3");
  const input = photos.getByLabel("Hacer foto");
  await expect(input).toHaveAttribute("capture", "environment");
  await input.setInputFiles({ name: "foto.jpg", mimeType: "image/jpeg", buffer: jpeg });
  const img = photos.getByRole("img", { name: "Foto 1 de la intervención" });
  await expect(img).toBeVisible({ timeout: 20_000 });
  await expect(photos).toContainText("1 de 3");
  // La imagen carga desde una URL firmada (no pública).
  expect(await img.getAttribute("src")).toMatch(/\/storage\/v1\/object\/sign\/work-order-photos\/.+token=/);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);

  const ctx = await browser.newContext();
  const adminPage = await ctx.newPage();
  await login(adminPage, "admin@flow.local", /\/dashboard$/);
  await adminPage.goto(`/work-orders/${id}`);
  const gallery = adminPage.getByRole("region", { name: /^Fotos/ });
  await expect(gallery.getByRole("img", { name: "Foto 1 de la intervención" })).toBeVisible();
  await expect(gallery.getByRole("button")).toHaveCount(0); // ni «Hacer foto» ni «Quitar»
  await expect(gallery.locator("input[type=file]")).toHaveCount(0);
  await ctx.close();
});

// #69/#78 · bodySizeLimit 4,5 MB (máximo de Vercel) > límite propio de 4 MB: un archivo de 4,2 MB llega a la acción y el
// técnico ve el mensaje propio, no un error genérico. Bytes que el navegador no decodifica
// (cabecera JPEG + relleno), así el cliente no lo reduce y viaja tal cual.
test("#78 un archivo de más de 4 MB (y < 4.500.000 bytes) muestra «La foto pesa más de 4 MB.»", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  const id = await createInProgressOrder(await signIn("admin@flow.local"), await signIn("tecnico1@flow.local"));
  const big = Buffer.alloc(Math.round(4.2 * 1024 * 1024), 0x41);
  expect(big.byteLength).toBeGreaterThan(4 * 1024 * 1024);
  expect(big.byteLength).toBeLessThan(4_500_000);
  big.set([0xff, 0xd8, 0xff, 0xe0]);

  await login(page, "tecnico1@flow.local", /\/my-orders$/);
  await page.goto(`/my-orders/${id}`);
  const photos = page.getByRole("region", { name: /^Fotos/ });
  await photos.getByLabel("Hacer foto").setInputFiles({ name: "grande.jpg", mimeType: "image/jpeg", buffer: big });
  await expect(photos.getByRole("alert")).toHaveText("La foto pesa más de 4 MB.", { timeout: 20_000 });
  await expect(photos).toContainText("0 de 3");
  await expect(page.getByText(/algo salió mal|error inesperado/i)).toHaveCount(0);
});
