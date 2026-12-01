import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { gotoWithSystemTheme, THEMES } from "./helpers";

/*
 * Revalidación #7 (ciclo 1): Select abierto sin aria-hidden-focus y, al cerrarlo,
 * la página vuelve a ser operable (sin restos de inert ni aria-hidden).
 */

const inertCount = (page: Page) => page.locator("[inert]").count();
const ariaHiddenBodyChildren = (page: Page) =>
  page.evaluate(
    () => Array.from(document.body.children).filter((c) => c.getAttribute("aria-hidden") === "true").length,
  );

async function expectPageOperable(page: Page) {
  expect(await inertCount(page), "elementos inert tras cerrar").toBe(0);
  expect(await ariaHiddenBodyChildren(page), "hijos de body con aria-hidden tras cerrar").toBe(0);

  // Tab avanza a otro elemento enfocable
  const before = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80));
  await page.keyboard.press("Tab");
  const after = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80));
  expect(after).not.toBe(before);
  expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);

  // Un clic en otro control funciona (plegar el menú lateral)
  const navBtn = page.getByRole("button", { name: /(Plegar|Desplegar) menú/ });
  const expanded = await navBtn.getAttribute("aria-expanded");
  await navBtn.click();
  await expect(navBtn).not.toHaveAttribute("aria-expanded", expanded ?? "");
  await navBtn.click();
  await expect(navBtn).toHaveAttribute("aria-expanded", expanded ?? "");

  // El interruptor de tema responde
  const toggle = page.getByRole("button", { name: "Modo oscuro" });
  const pressed = await toggle.getAttribute("aria-pressed");
  await toggle.click();
  await expect(toggle).not.toHaveAttribute("aria-pressed", pressed ?? "");
}

test("con todo cerrado no hay ningún elemento inert", async ({ page }) => {
  await gotoWithSystemTheme(page, "/guia-estilo", "light");
  expect(await inertCount(page)).toBe(0);
});

for (const theme of THEMES) {
  test.describe(`Select (tema ${theme})`, () => {
    test.beforeEach(async ({ page }) => {
      await gotoWithSystemTheme(page, "/guia-estilo", theme);
    });

    test("abierto: axe sin aria-hidden-focus ni otras violaciones; el resto de la página no es enfocable", async ({
      page,
    }) => {
      await page.getByRole("combobox", { name: "Cliente" }).click();
      await expect(page.getByRole("listbox")).toBeVisible();
      await page.waitForTimeout(300);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      const ids = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
      expect(ids).toEqual([]);

      // Con la lista abierta, Tab no saca el foco de la lista
      await page.keyboard.press("Tab");
      const inList = await page.evaluate(
        () => !!document.activeElement?.closest('[role="listbox"], [data-slot="select-content"]'),
      );
      const onBody = await page.evaluate(() => document.activeElement === document.body);
      expect(inList || onBody, "el foco salió de la lista abierta").toBe(true);
    });

    test("cerrar con Escape: foco en el disparador, sin inert y página operable", async ({ page }) => {
      const select = page.getByRole("combobox", { name: "Cliente" });
      await select.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("listbox")).toBeVisible();
      expect(await inertCount(page)).toBeGreaterThan(0);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("listbox")).toBeHidden();
      await expect(select).toBeFocused();
      await expectPageOperable(page);
    });

    test("cerrar eligiendo con teclado: cambia el valor, foco en el disparador y página operable", async ({
      page,
    }) => {
      const select = page.getByRole("combobox", { name: "Cliente" });
      const before = (await select.innerText()).trim();
      await select.focus();
      await page.keyboard.press("Enter");
      const focused = page.locator('[role="option"]:focus');
      await expect(focused).toHaveCount(1);
      const first = (await focused.textContent())?.trim() ?? "";
      await page.keyboard.press("ArrowDown");
      await expect(focused).not.toHaveText(first);
      await page.keyboard.press("Enter");
      await expect(page.getByRole("listbox")).toBeHidden();
      await expect(select).not.toHaveText(before);
      await expect(select).toBeFocused();
      await expectPageOperable(page);
    });

    test("cerrar eligiendo con el ratón: página operable", async ({ page }) => {
      const select = page.getByRole("combobox", { name: "Cliente" });
      await select.click();
      await page.getByRole("option").nth(1).click();
      await expect(page.getByRole("listbox")).toBeHidden();
      await expectPageOperable(page);
    });

    test("varias aperturas seguidas no dejan restos de inert", async ({ page }) => {
      const select = page.getByRole("combobox", { name: "Cliente" });
      for (let i = 0; i < 3; i++) {
        await select.click();
        await expect(page.getByRole("listbox")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("listbox")).toBeHidden();
      }
      await expectPageOperable(page);
    });

    test("Select dentro del modal: al cerrarlo el modal sigue operable y luego se cierra bien", async ({ page }) => {
      const trigger = page.getByRole("button", { name: "Asignar OT-2026-0139" });
      await trigger.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      const tec = dialog.getByRole("combobox", { name: "Técnico" });
      await tec.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("listbox")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("listbox")).toBeHidden();
      await expect(dialog, "Escape del Select no debe cerrar el modal").toBeVisible();
      await expect(tec).toBeFocused();
      expect(await dialog.evaluate((d) => !!d.closest("[inert]"))).toBe(false);
      await page.keyboard.press("Tab");
      expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
      await expectPageOperable(page);
    });
  });
}
