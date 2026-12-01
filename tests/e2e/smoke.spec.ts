import { expect, test } from "@playwright/test";

test("/login responde con 200 y renderiza", async ({ page }) => {
  const response = await page.goto("/login");
  expect(response, "sin respuesta del servidor").not.toBeNull();
  expect(response!.status()).toBe(200);
  await expect(page.locator("body")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
