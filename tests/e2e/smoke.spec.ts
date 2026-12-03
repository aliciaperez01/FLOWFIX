import { expect, test } from "@playwright/test";

test("/login responde con 200 y renderiza", async ({ page }) => {
  const response = await page.goto("/login");
  expect(response, "sin respuesta del servidor").not.toBeNull();
  expect(response!.status()).toBe(200);
  await expect(page.locator("body")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

/* Issue #27 (§6.6): marca FlowFix en pestaña y login; Next sirve los iconos de src/app. */
test("marca FlowFix: título, wordmark e iconos servidos", async ({ page, request }) => {
  await page.goto("/login");
  await expect(page).toHaveTitle(/FlowFix/);
  await expect(page.locator("main").getByText("FlowFix", { exact: true })).toBeVisible();
  const hrefs = await page
    .locator('link[rel="icon"], link[rel="apple-touch-icon"]')
    .evaluateAll((ls) => ls.map((l) => (l as HTMLLinkElement).getAttribute("href")!));
  for (const name of ["/favicon.ico", "/icon.svg", "/apple-icon.png"]) {
    const href = hrefs.find((h) => h.startsWith(name));
    expect(href, `falta <link> a ${name}`).toBeTruthy();
    const res = await request.get(href!);
    expect(res.status(), name).toBe(200);
  }
});
