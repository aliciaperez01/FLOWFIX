import { expect, test, type Page } from "@playwright/test";

import { gotoWithSystemTheme, THEMES } from "./helpers";

/* CA-6 (Issue #7) y §6.5 regla 5: todo operable con teclado y foco visible en ambos temas. */

type FocusInfo = {
  tag: string;
  name: string;
  outline: string;
  outlineWidth: number;
  boxShadow: string;
  visible: boolean;
};

async function focusedInfo(page: Page): Promise<FocusInfo | null> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      tag: el.tagName.toLowerCase(),
      name: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40),
      outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
      outlineWidth: cs.outlineStyle === "none" ? 0 : parseFloat(cs.outlineWidth),
      boxShadow: cs.boxShadow,
      visible: r.width > 0 && r.height > 0,
    };
  });
}

/* Indicador visible: contorno ≥ 2px o anillo con box-shadow (§6.2 «Foco»). */
function hasFocusIndicator(f: FocusInfo) {
  return f.outlineWidth >= 2 || (f.boxShadow !== "none" && /0px 0px 0px [2-9]/.test(f.boxShadow));
}

for (const theme of THEMES) {
  test.describe(`teclado (tema ${theme})`, () => {
    test("el primer Tab muestra «Saltar al contenido» y lleva al contenido", async ({ page }) => {
      await gotoWithSystemTheme(page, "/guia-estilo", theme);
      await page.keyboard.press("Tab");
      const skip = page.getByRole("link", { name: "Saltar al contenido" });
      await expect(skip).toBeFocused();
      await expect(skip).toBeInViewport();
      const box = await skip.boundingBox();
      expect(box!.width).toBeGreaterThan(20);
      await page.keyboard.press("Enter");
      await expect(page.locator("#contenido")).toBeFocused();
    });

    for (const path of ["/login", "/guia-estilo"]) {
      test(`${path}: todos los elementos enfocables muestran foco visible`, async ({ page }) => {
        await gotoWithSystemTheme(page, path, theme);
        const seen: FocusInfo[] = [];
        const failures: string[] = [];
        for (let i = 0; i < 80; i++) {
          await page.keyboard.press("Tab");
          await page.waitForTimeout(250); // fin de la transición del anillo (180 ms)
          const f = await focusedInfo(page);
          if (!f || f.tag === "nextjs-portal") break; // nextjs-portal: overlay de desarrollo de Next, no existe en producción
          if (seen.length && seen[0].name === f.name && seen[0].tag === f.tag) break; // ciclo completo
          seen.push(f);
          if (!f.visible) failures.push(`invisible: ${f.tag} «${f.name}»`);
          else if (!hasFocusIndicator(f)) failures.push(`sin foco visible: ${f.tag} «${f.name}» (${f.outline})`);
        }
        expect(seen.length).toBeGreaterThan(path === "/login" ? 3 : 15);
        expect(failures).toEqual([]);
      });
    }

    test("modal: se abre con Enter, atrapa el foco, Escape cierra y devuelve el foco", async ({ page }) => {
      await gotoWithSystemTheme(page, "/guia-estilo", theme);
      const trigger = page.getByRole("button", { name: "Asignar OT-2026-0139" });
      await trigger.focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press("Tab");
        await page.waitForTimeout(250);
        const inside = await dialog.evaluate((d) => d.contains(document.activeElement));
        expect(inside, `foco fuera del modal tras ${i + 1} Tab`).toBe(true);
        const f = await focusedInfo(page);
        expect(hasFocusIndicator(f!), `foco visible en ${f!.tag} «${f!.name}»`).toBe(true);
      }
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
    });

    test("menú de acciones: se abre con teclado, flechas navegan, Escape cierra", async ({ page }) => {
      await gotoWithSystemTheme(page, "/guia-estilo", theme);
      const trigger = page.getByRole("button", { name: "Acciones de la orden" });
      await trigger.focus();
      await page.keyboard.press("Enter");
      const menu = page.getByRole("menu");
      await expect(menu).toBeVisible();
      await page.keyboard.press("ArrowDown");
      await expect(page.locator('[role="menuitem"]:focus')).toHaveCount(1);
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(trigger).toBeFocused();
    });

    test("select: se abre con teclado y cambia el valor", async ({ page }) => {
      await gotoWithSystemTheme(page, "/guia-estilo", theme);
      const select = page.getByRole("combobox", { name: "Cliente" });
      const before = (await select.innerText()).trim();
      await select.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("listbox")).toBeVisible();
      const focusedOption = page.locator('[role="option"]:focus');
      await expect(focusedOption).toHaveCount(1);
      const first = (await focusedOption.textContent())?.trim();
      await page.keyboard.press("ArrowDown");
      await expect(focusedOption).not.toHaveText(first ?? "");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("listbox")).toBeHidden();
      await expect(select).not.toHaveText(before);
      await expect(select).toBeFocused();
    });
  });
}
