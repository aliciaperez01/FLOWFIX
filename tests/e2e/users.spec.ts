import { randomUUID } from "node:crypto";

import { expect, test, type Browser, type Page } from "@playwright/test";

import { appStatus, listRow, openRow, passMfa } from "./helpers";
import { resetRateLimits } from "./rate-limits";

/*
 * Issue #19 — Usuarios (SPEC §3.7 F-USR, RN-05). Solo flujos que requieren navegador;
 * permisos, validación, atomicidad y RPC se cubren en tests/integration/users.test.ts.
 * Los usuarios se crean aquí con email único (`test-e2e-…@flow.local`); el seed no se bloquea.
 */

// Issue #99: contadores de RN-13 a cero antes del spec.
test.beforeAll(resetRateLimits);

const SEED_PASSWORD = "flow-dev-123";
const TEMP = "temporal-e2e-123";

async function login(page: Page, email: string, password = SEED_PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
}

async function createViaUi(page: Page, role: "Técnico" | "Administrador") {
  const name = `E2E Usuario ${randomUUID().slice(0, 8)}`;
  const email = `test-e2e-${randomUUID()}@flow.local`;
  await page.goto("/users");
  await page.getByRole("button", { name: "Nuevo usuario" }).click();
  const dialog = page.getByRole("dialog", { name: "Nuevo usuario" });
  await dialog.getByLabel("Nombre").fill(name);
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Rol").selectOption({ label: role });
  await dialog.getByLabel("Contraseña temporal").fill(TEMP);
  await dialog.getByRole("button", { name: "Crear usuario" }).click();
  await expect(dialog).toBeHidden();
  await expect(appStatus(page)).toContainText(name);
  return { name, email };
}

async function freshPage(browser: Browser) {
  return (await browser.newContext()).newPage();
}

test.describe("admin", () => {
  // Flujos con varias sesiones y altas reales: más largos que el límite por defecto.
  test.describe.configure({ timeout: 60_000 });
  test.beforeEach(async ({ page }) => {
    await login(page, "admin@flow.local");
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("CA-1/CA-2: el enlace «Usuarios» navega; el técnico creado entra en /my-orders y aparece en /technicians; el admin creado entra en /dashboard", async ({ page, browser }) => {
    await page.getByRole("link", { name: "Usuarios" }).click();
    await expect(page).toHaveURL(/\/users$/);
    await expect(page.getByRole("heading", { level: 1, name: "Usuarios" })).toBeVisible();

    const tech = await createViaUi(page, "Técnico");
    // La lista va paginada de 10 y ordenada por nombre: se filtra por email para encontrar la fila.
    await page.goto(`/users?q=${encodeURIComponent(tech.email)}`);
    await expect(listRow(page, "Usuarios", tech.email)).toContainText("Activo");
    await page.goto(`/technicians?q=${encodeURIComponent(tech.name)}`);
    await expect(listRow(page, "Técnicos", tech.name)).toBeVisible();
    const admin = await createViaUi(page, "Administrador");

    const techPage = await freshPage(browser);
    await login(techPage, tech.email, TEMP);
    await expect(techPage).toHaveURL(/\/my-orders$/);
    const adminPage = await freshPage(browser);
    await login(adminPage, admin.email, TEMP);
    await expect(adminPage).toHaveURL(/\/dashboard$/);
  });

  test("CA-4/CA-5: bloquear expulsa la sesión abierta y rechaza el login; desbloquear lo devuelve; el admin no tiene botón para bloquearse", async ({ page, browser }) => {
    await page.goto("/users?q=admin%40flow.local");
    const self = listRow(page, "Usuarios", "admin@flow.local");
    await expect(self).toContainText("(tú)");
    // #48 CA-3: ni la fila ni el modal propio ofrecen Bloquear.
    await expect(self.getByRole("button", { name: /Bloquear/ })).toHaveCount(0);
    const selfName = (await self.getByRole("button").first().innerText()).trim();
    const selfDialog = await openRow(page, "Usuarios", selfName, /\(tú\)/);
    await expect(selfDialog).toContainText("admin@flow.local");
    await expect(selfDialog.getByRole("button", { name: /Bloquear/ })).toHaveCount(0);
    await page.keyboard.press("Escape");

    const user = await createViaUi(page, "Técnico");
    const victim = await freshPage(browser);
    await login(victim, user.email, TEMP);
    await expect(victim).toHaveURL(/\/my-orders$/);

    await page.goto(`/users?q=${encodeURIComponent(user.email)}`);
    await (await openRow(page, "Usuarios", user.name)).getByRole("button", { name: /Bloquear/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Bloquear" }).click();
    await expect(appStatus(page)).toContainText("bloqueado");

    await victim.reload();
    await expect(victim).toHaveURL(/\/login/);
    await login(victim, user.email, TEMP);
    await expect(victim).toHaveURL(/\/login/);

    await page.goto(`/users?q=${encodeURIComponent(user.email)}&status=inactive`);
    const row = listRow(page, "Usuarios", user.email);
    await expect(row).toContainText("Bloqueado");
    await (await openRow(page, "Usuarios", user.name)).getByRole("button", { name: /Desbloquear/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Desbloquear" }).click();
    await expect(appStatus(page)).toContainText("desbloqueado");

    // La misma pestaña expulsada: su sesión antigua no revive al desbloquear; vuelve a pedir contraseña.
    await victim.goto("/my-orders");
    await expect(victim).toHaveURL(/\/login/);
    await login(victim, user.email, TEMP);
    await expect(victim).toHaveURL(/\/my-orders$/);
  });

  test("#84 CA-4: otro admin ve al principal con «Principal» y sin Bloquear (fila ni modal)", async ({ page, browser }) => {
    const other = await createViaUi(page, "Administrador");
    const otherPage = await freshPage(browser);
    await login(otherPage, other.email, TEMP);
    await expect(otherPage).toHaveURL(/\/dashboard$/);

    await otherPage.goto("/users?q=admin%40flow.local");
    const owner = listRow(otherPage, "Usuarios", "admin@flow.local");
    await expect(owner).toContainText("Principal");
    await expect(owner).not.toContainText("(tú)");
    await expect(owner.getByRole("button", { name: /Bloquear/ })).toHaveCount(0);
    const ownerName = (await owner.getByRole("button").first().innerText()).replace(/\s*Principal\s*$/, "").trim();
    const dialog = await openRow(otherPage, "Usuarios", ownerName);
    await expect(dialog).toContainText("Principal");
    await expect(dialog.getByRole("button", { name: /Bloquear/ })).toHaveCount(0);
  });
});

test("CA-6: un técnico que abre /users es redirigido y el HTML no contiene emails de otros usuarios", async ({ page, context }) => {
  await login(page, "tecnico1@flow.local");
  await expect(page).toHaveURL(/\/my-orders$/);
  await page.goto("/users");
  await expect(page).toHaveURL(/\/my-orders$/);
  const html = await (await context.request.get("/users", { maxRedirects: 0 })).text();
  for (const leaked of ["admin@flow.local", "tecnico2@flow.local", "Teresa Técnica"]) {
    expect(html, leaked).not.toContain(leaked);
  }
});
