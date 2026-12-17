import { expect, test } from "@playwright/test";

import { gotoWithSystemTheme, measureContrast, THEMES } from "./helpers";

/*
 * Contraste real medido (§6.5 reglas 3 y 9: AA en ambos temas).
 * Texto normal ≥ 4.5:1. Se imprime cada medida en la salida del test.
 */

const AA = 4.5;

const TARGETS: { label: string; selector: string }[] = [
  { label: "nav: enlace normal", selector: 'nav[aria-label="Navegación principal"] a:not([aria-current]) .flow-side-label' },
  { label: "nav: enlace activo", selector: 'nav[aria-label="Navegación principal"] a[aria-current="page"] .flow-side-label' },
  { label: "nav: marca «Flow»", selector: ".flow-side-brand .flow-side-label" },
  { label: "nav: marca «Fix»", selector: ".flow-side-brand .flow-side-label > span" },
  { label: "chip prioridad baja", selector: '[data-priority="low"]:not(tr):not(td *)' },
  { label: "chip prioridad media", selector: '[data-priority="medium"]:not(tr):not(td *)' },
  { label: "chip prioridad alta", selector: '[data-priority="high"]:not(tr):not(td *)' },
  { label: "chip prioridad urgente", selector: '[data-priority="urgent"]:not(tr):not(td *)' },
  { label: "tabla: prioridad URGENTE", selector: 'tr[data-priority="urgent"] td:first-child [data-priority]' },
  { label: "tabla: prioridad baja", selector: 'tr[data-priority="low"] td:first-child [data-priority]' },
  { label: "estado pendiente", selector: '[data-status="pending"]' },
  { label: "estado asignada", selector: '[data-status="assigned"]' },
  { label: "estado en curso", selector: '[data-status="in_progress"]' },
  { label: "estado completada", selector: '[data-status="completed"]' },
  { label: "estado cancelada", selector: '[data-status="cancelled"]' },
];

for (const theme of THEMES) {
  test(`contraste AA de navegación, prioridad y estados (tema ${theme})`, async ({ page }) => {
    await gotoWithSystemTheme(page, "/guia-estilo", theme);
    const failures: string[] = [];
    for (const t of TARGETS) {
      const count = await page.locator(t.selector).count();
      expect(count, `no se encontró ${t.label}`).toBeGreaterThan(0);
      const m = await measureContrast(page, t.selector);
      const line = `${theme} · ${t.label}: ${m.ratio}:1 (texto rgb(${m.fg}) sobre rgb(${m.bg}), ${m.fontSize} ${m.fontWeight})`;
      test.info().annotations.push({ type: "contraste", description: line });
      if (m.ratio < AA) failures.push(line);
    }
    expect(failures, "textos por debajo de AA (4.5:1)").toEqual([]);
  });
}

/* Wordmark del login (§6.6): «Flow» y «Fix» AA en ambos temas. */
for (const theme of THEMES) {
  test(`contraste AA del wordmark FlowFix en el login (tema ${theme})`, async ({ page }) => {
    await gotoWithSystemTheme(page, "/login", theme);
    for (const selector of ["main span:has(> .text-brand-fix)", "main .text-brand-fix"]) {
      await expect(page.locator(selector)).toHaveCount(1);
      const m = await measureContrast(page, selector);
      test.info().annotations.push({ type: "contraste", description: `${theme} · login ${selector}: ${m.ratio}:1` });
      expect(m.ratio, `${selector} por debajo de AA`).toBeGreaterThanOrEqual(AA);
    }
  });
}
