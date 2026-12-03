import { expect, test } from "@playwright/test";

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
  await expect(page).not.toHaveURL(/\/login$/);

  const response = await page.goto("/ruta-que-no-existe");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "Página no encontrada" })).toBeVisible();
  await expect(page.getByText("La página que buscas no existe o no tienes acceso a ella.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ir al inicio" })).toHaveAttribute("href", "/");
  await expect(page.locator("body")).not.toContainText(/could not be found|This page/i);
});
