import { expect, test } from "@playwright/test";
import { passMfa } from "./helpers";
import { randomUUID } from "node:crypto";

/*
 * Issue #26 · criterio 2 (ARCHITECTURE §8): ruta inexistente → 404 propio en español.
 * El error de carga (criterio 1) se cubre en tests/unit/error-state.test.tsx: provocarlo
 * aquí exige tocar producción o parar la BD en mitad de la batería.
 */
test("ruta inexistente muestra el 404 propio en español", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@flow.local");
  await page.getByLabel("Contraseña").fill("flow-dev-123");
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
  await expect(page).not.toHaveURL(/\/login$/);

  const response = await page.goto("/ruta-que-no-existe");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "Página no encontrada" })).toBeVisible();
  await expect(page.getByText("La página que buscas no existe o no tienes acceso a ella.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ir al inicio" })).toHaveAttribute("href", "/");
  await expect(page.locator("body")).not.toContainText(/could not be found|This page/i);
});

/* Issue #37 · criterio 3: orden inexistente → 404 dentro del área de contenido, un solo main#contenido. */
for (const [email, path] of [
  ["admin@flow.local", "/work-orders/"],
  ["tecnico1@flow.local", "/my-orders/"],
] as const) {
  test(`orden inexistente en ${path}: 404 dentro del menú con un solo main#contenido`, async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Contraseña").fill("flow-dev-123");
    await page.getByRole("button", { name: "Iniciar sesión" }).click();
    await passMfa(page);
    await expect(page).not.toHaveURL(/\/login$/);

    await page.goto(`${path}${randomUUID()}`);
    await expect(page.getByRole("heading", { level: 1, name: "Página no encontrada" })).toBeVisible();
    await expect(page.locator("main")).toHaveCount(1);
    await expect(page.locator("main#contenido")).toHaveCount(1);
    await expect(page.locator("main#contenido").getByRole("heading", { name: "Página no encontrada" })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Menú lateral" })).toBeVisible();
  });
}
