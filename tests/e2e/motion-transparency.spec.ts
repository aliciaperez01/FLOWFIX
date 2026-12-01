import { expect, test, type Page } from "@playwright/test";

import { gotoWithSystemTheme, THEMES } from "./helpers";

/*
 * CA-7 (Issue #7) y §6.5 reglas 6 y 7.
 * Playwright no expone `prefers-reduced-transparency` en emulateMedia: se emula
 * con CDP (Emulation.setEmulatedMedia), disponible solo en Chromium.
 */

async function transitionDurations(page: Page) {
  return page.evaluate(() => {
    const pick = (sel: string) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el).transitionDuration : "absent";
    };
    return {
      body: pick("body"),
      sidebar: pick(".flow-side, aside"),
      toggleKnob: pick('[data-slot="theme-toggle"] > span'),
      navLink: pick('nav[aria-label="Navegación principal"] a'),
      button: pick('[data-slot="button"], button'),
    };
  });
}

test("sin preferencia de movimiento reducido hay transiciones de 180 ms", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await gotoWithSystemTheme(page, "/guia-estilo", "light");
  const d = await transitionDurations(page);
  expect(d.sidebar).toContain("0.18s");
  expect(d.body).toContain("0.18s");
});

for (const theme of THEMES) {
  test(`prefers-reduced-motion: sin transiciones ni animaciones (tema ${theme})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await gotoWithSystemTheme(page, "/guia-estilo", theme);
    const d = await transitionDurations(page);
    for (const [k, v] of Object.entries(d)) {
      if (v === "absent") continue;
      expect(v.split(",").every((x) => parseFloat(x) === 0), `${k}: ${v}`).toBe(true);
    }
    // Al abrir el modal tampoco hay animación
    await page.getByRole("button", { name: "Asignar OT-2026-0139" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const anim = await dialog.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { name: cs.animationName, duration: cs.animationDuration };
    });
    expect(anim.name === "none" || parseFloat(anim.duration) === 0, JSON.stringify(anim)).toBe(true);
  });
}

async function glassStyles(page: Page) {
  await page.getByRole("button", { name: "Asignar OT-2026-0139" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog.evaluate((el) => {
    const cs = getComputedStyle(el);
    const probe = document.createElement("div");
    probe.style.backgroundColor = "var(--surface)";
    document.body.appendChild(probe);
    const surface = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return {
      backdrop: cs.backdropFilter,
      bg: cs.backgroundColor,
      surface,
    };
  });
}

for (const theme of THEMES) {
  test(`vidrio por defecto: desenfoque 16px y fondo translúcido (tema ${theme})`, async ({ page }) => {
    await gotoWithSystemTheme(page, "/guia-estilo", theme);
    const g = await glassStyles(page);
    expect(g.backdrop).toContain("blur(16px)");
    expect(g.bg).not.toBe(g.surface);
  });

  test(`prefers-reduced-transparency (CDP): el vidrio pasa a --surface opaco (tema ${theme})`, async ({
    page,
  }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setEmulatedMedia", {
      features: [
        { name: "prefers-reduced-transparency", value: "reduce" },
        { name: "prefers-color-scheme", value: theme },
      ],
    });
    await page.goto("/guia-estilo");
    const supported = await page.evaluate(
      () => matchMedia("(prefers-reduced-transparency: reduce)").matches,
    );
    expect(supported, "Chromium no aplicó la emulación de prefers-reduced-transparency").toBe(true);
    await page.waitForLoadState("networkidle");
    const g = await glassStyles(page);
    expect(g.backdrop).toBe("none");
    expect(g.bg).toBe(g.surface);
    expect(g.bg).not.toMatch(/rgba\(.*, 0?\.\d+\)$/);
  });
}
