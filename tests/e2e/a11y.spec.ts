import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { gotoWithSystemTheme, THEMES } from "./helpers";

/* CA-2 (Issue #7): axe-core sin violaciones en /login (antes /) y /guia-estilo, claro y oscuro. */

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function expectNoViolations(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
  );
  expect(summary, `violaciones de axe en ${label}`).toEqual([]);
}

for (const theme of THEMES) {
  for (const path of ["/login", "/guia-estilo"]) {
    test(`axe sin violaciones en ${path} (tema ${theme})`, async ({ page }) => {
      await gotoWithSystemTheme(page, path, theme);
      await expectNoViolations(page, `${path} ${theme}`);
    });
  }

  test(`axe sin violaciones con el modal abierto (tema ${theme})`, async ({ page }) => {
    await gotoWithSystemTheme(page, "/guia-estilo", theme);
    await page.getByRole("button", { name: "Asignar OT-2026-0139" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(300); // fin de la animación de entrada
    await expectNoViolations(page, `modal ${theme}`);
  });

  test(`axe sin violaciones con el menú de acciones abierto (tema ${theme})`, async ({ page }) => {
    await gotoWithSystemTheme(page, "/guia-estilo", theme);
    await page.getByRole("button", { name: "Acciones de la orden" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.waitForTimeout(300);
    await expectNoViolations(page, `menú ${theme}`);
  });

  test(`axe sin violaciones con un select abierto (tema ${theme})`, async ({ page }) => {
    await gotoWithSystemTheme(page, "/guia-estilo", theme);
    await page.getByRole("combobox", { name: "Cliente" }).click();
    await expect(page.getByRole("listbox")).toBeVisible();
    await page.waitForTimeout(300);
    await expectNoViolations(page, `select ${theme}`);
  });
}
