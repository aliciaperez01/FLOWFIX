import { expect, test, type Page } from "@playwright/test";

import { signIn } from "../integration/helpers";
import { waitForHydration, passMfa } from "./helpers";

/* Issue #43 · auditoría de visibilidad: enlace PRE-… al presupuesto y detalle de orden sin desborde a 390. */

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@flow.local");
  await page.getByLabel("Contraseña").fill("flow-dev-123");
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function quotes() {
  const admin = await signIn("admin@flow.local");
  const { data, error } = await admin.from("quotes").select("id, code, work_order_id").order("code");
  if (error) throw error;
  return data as { id: string; code: string; work_order_id: string | null }[];
}

test("el enlace PRE-… del detalle de orden abre ese presupuesto; ?quote abre uno de la página 2 y se limpia al cerrar", async ({ page }) => {
  test.setTimeout(90_000);
  const all = await quotes();
  const accepted = all.find((quote) => quote.work_order_id);
  expect(accepted, "el seed tiene un presupuesto aceptado").toBeTruthy();
  await login(page);

  await page.goto(`/work-orders/${accepted!.work_order_id}`);
  await waitForHydration(page);
  await page.getByRole("link", { name: accepted!.code, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`quote=${accepted!.id}`));
  await expect(page.getByRole("dialog", { name: new RegExp(`^${accepted!.code} · `) })).toBeVisible();

  // El más antiguo queda fuera de la primera página (10 por página, orden descendente).
  expect(all.length).toBeGreaterThan(10);
  const oldest = all[0];
  await page.goto(`/activity/quotes?quote=${oldest.id}`);
  await waitForHydration(page);
  const dialog = page.getByRole("dialog", { name: new RegExp(`^${oldest.code} · `) });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(new URL(page.url()).searchParams.get("quote")).toBeNull();
  await expect(page.getByText(/Página 2 de/)).toBeVisible();
});

test("detalle de orden con servicios sin desborde horizontal a 390", async ({ page }) => {
  const accepted = (await quotes()).find((quote) => quote.work_order_id)!;
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto(`/work-orders/${accepted.work_order_id}`);
  await waitForHydration(page);
  await expect(page.getByRole("heading", { name: "Servicios e importe" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
});
