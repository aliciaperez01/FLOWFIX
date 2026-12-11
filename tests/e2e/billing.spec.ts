import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

import { createClientRow, signIn } from "../integration/helpers";
import { waitForHydration } from "./helpers";

/*
 * Issue #49 parte 2 (SPEC §3.8, RN-07). Importes, validación, errores y permisos de las acciones:
 * tests/unit/billing.test.tsx y tests/integration/billing-actions.test.ts. Aquí, solo el flujo feliz en
 * navegador y el acceso del técnico. Next deja rutas visitadas ocultas en el DOM: selectores por rol.
 */

const PASSWORD = "flow-dev-123";

async function login(page: Page, email: string, home: RegExp) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(home);
}

test("admin: servicio → presupuesto → enviar → aceptar crea la orden; Actividad activa en el menú", async ({ page }) => {
  test.setTimeout(90_000);
  const clientId = await createClientRow(await signIn("admin@flow.local"));
  const serviceName = `E2E servicio ${randomUUID().slice(0, 8)}`;
  await login(page, "admin@flow.local", /\/dashboard$/);

  await page.goto("/activity/services");
  await waitForHydration(page);
  const nav = page.getByRole("navigation", { name: /principal|menú|navegación/i }).first();
  await expect(nav.getByRole("link", { name: "Actividad" })).toHaveAttribute("aria-current", "page");
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Servicios" })).toHaveAttribute("aria-current", "page");

  await page.getByRole("button", { name: "Nuevo servicio" }).click();
  const svcDialog = page.getByRole("dialog", { name: "Nuevo servicio" });
  await svcDialog.getByLabel("Nombre").fill(serviceName);
  await svcDialog.getByLabel("Precio sin IVA (€)").fill("45,50");
  await svcDialog.getByLabel("IVA (%)").fill("21");
  await svcDialog.getByRole("button", { name: "Crear servicio" }).click();
  await expect(page.getByText(serviceName).first()).toBeVisible();

  await page.goto(`/activity/quotes?client=${clientId}`);
  await waitForHydration(page);
  await expect(nav.getByRole("link", { name: "Actividad" })).toHaveAttribute("aria-current", "page");
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Nuevo presupuesto" }).click();
  const editor = page.getByRole("dialog", { name: "Nuevo presupuesto" });
  await editor.getByLabel("Cliente").selectOption(clientId);
  await editor.getByLabel("Servicio de la línea 1").selectOption({ label: serviceName });
  await editor.getByLabel("Cantidad de la línea 1").fill("2");
  // 2 × 45,50 = 91,00 € base; IVA 19,11 €; total 110,11 €
  await expect(editor.getByText("110,11 €")).toBeVisible();
  await editor.getByRole("button", { name: "Crear borrador" }).click();
  await expect(editor).toBeHidden();

  const list = page.getByRole("list", { name: "Presupuestos" });
  await expect(list.locator("span:visible", { hasText: /^Total: 110,11 €$/ }).first()).toBeVisible();
  await list.getByRole("button", { name: /^PRE-\d+/ }).first().click();
  const detail = page.getByRole("dialog", { name: /^PRE-\d+ · / });
  await detail.getByRole("button", { name: /^Enviar PRE-/ }).click();
  await page.getByRole("dialog", { name: "¿Enviar este presupuesto?" }).getByRole("button", { name: "Enviar" }).click();
  await expect(detail.getByText("Enviado").first()).toBeVisible();
  await expect(detail.getByRole("button", { name: /^Editar/ })).toHaveCount(0);

  await detail.getByRole("button", { name: /^Aceptar PRE-/ }).click();
  const accept = page.getByRole("dialog", { name: /^Aceptar PRE-/ });
  await accept.getByLabel("Título de la orden").fill("Orden E2E desde presupuesto");
  await accept.getByLabel("Tipo").selectOption({ index: 1 });
  await accept.getByLabel("Prioridad").selectOption("medium");
  await accept.getByRole("button", { name: "Aceptar y crear orden" }).click();
  await expect(detail.getByRole("link", { name: /^Ver orden OT-/ })).toHaveAttribute("href", /^\/work-orders\//);
  await expect(detail.getByText("Aceptado").first()).toBeVisible();
});

test("técnico: no accede a Servicios ni a Presupuestos ni ve precios (RN-07)", async ({ page }) => {
  await login(page, "tecnico1@flow.local", /\/my-orders$/);
  for (const path of ["/activity/services", "/activity/quotes"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/my-orders$/);
    await expect(page.getByText("€")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Presupuestos" })).toHaveCount(0);
  }
});
