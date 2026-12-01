import { expect, test } from "@playwright/test";

import { gotoWithSystemTheme, THEMES } from "./helpers";

/* CA-5 (Issue #7), §6.3 y §6.4 «Tabla de órdenes». */

const PRIORITY_TEXT = /^(baja|media|alta|urgente)$/i;
const STATUS_TEXT = /^(Pendiente|Asignada|En curso|Completada|Cancelada)$/;
const P_URGENT: Record<(typeof THEMES)[number], string> = {
  light: "rgb(194, 59, 59)", // #C23B3B
  dark: "rgb(236, 106, 106)", // #EC6A6A
};

for (const theme of THEMES) {
  test.describe(`tabla de ejemplo (tema ${theme})`, () => {
    test.beforeEach(async ({ page }) => {
      await gotoWithSystemTheme(page, "/guia-estilo", theme);
    });

    const table = (page: import("@playwright/test").Page) =>
      page.getByRole("region", { name: /Órdenes recientes/ }).getByRole("table");

    test("la prioridad es la primera columna y siempre lleva texto", async ({ page }) => {
      const headers = table(page).getByRole("columnheader");
      await expect(headers.first()).toHaveText("Prioridad");

      const rows = table(page).locator("tbody tr");
      const count = await rows.count();
      expect(count).toBeGreaterThan(0);
      for (let i = 0; i < count; i++) {
        const text = (await rows.nth(i).locator("td").first().innerText()).trim();
        expect(text, `fila ${i}`).toMatch(PRIORITY_TEXT);
      }
    });

    test("el estado lleva texto e icono (no solo color)", async ({ page }) => {
      const headers = await table(page).getByRole("columnheader").allTextContents();
      const statusIdx = headers.findIndex((h) => h.trim().toLowerCase() === "estado");
      expect(statusIdx).toBeGreaterThan(0);

      const rows = table(page).locator("tbody tr");
      const count = await rows.count();
      for (let i = 0; i < count; i++) {
        const cell = rows.nth(i).locator("td").nth(statusIdx);
        expect((await cell.innerText()).trim(), `fila ${i}`).toMatch(STATUS_TEXT);
        await expect(cell.locator("svg")).toHaveCount(1);
      }
    });

    test("las urgentes van primero y la fila urgente está rodeada en rojo (2px)", async ({ page }) => {
      const rows = table(page).locator("tbody tr");
      const firstText = (await rows.first().locator("td").first().innerText()).trim();
      expect(firstText).toMatch(/^urgente$/i);

      // Todas las urgentes están antes que cualquier no urgente
      const prios = await rows.evaluateAll((trs) =>
        trs.map((tr) => (tr.querySelector("td")?.textContent ?? "").trim().toLowerCase()),
      );
      const lastUrgent = prios.lastIndexOf("urgente");
      const firstOther = prios.findIndex((p) => p !== "urgente");
      expect(lastUrgent).toBeLessThan(firstOther);

      // Icono de aviso + texto en la celda de prioridad
      await expect(rows.first().locator("td").first().locator("svg")).toHaveCount(1);

      const borders = await rows.first().evaluate((tr) => {
        const cells = [...tr.querySelectorAll("td")];
        return cells.map((td, i) => {
          const cs = getComputedStyle(td);
          return {
            i,
            top: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`,
            bottom: `${cs.borderBottomWidth} ${cs.borderBottomStyle} ${cs.borderBottomColor}`,
            left: `${cs.borderLeftWidth} ${cs.borderLeftStyle} ${cs.borderLeftColor}`,
            right: `${cs.borderRightWidth} ${cs.borderRightStyle} ${cs.borderRightColor}`,
            last: i === cells.length - 1,
          };
        });
      });
      const red = `2px solid ${P_URGENT[theme]}`;
      for (const b of borders) {
        expect(b.top, `borde superior celda ${b.i}`).toBe(red);
        expect(b.bottom, `borde inferior celda ${b.i}`).toBe(red);
        if (b.i === 0) expect(b.left, "borde izquierdo").toBe(red);
        if (b.last) expect(b.right, "borde derecho").toBe(red);
      }

      // Fondo rojo suave en la fila
      const rowBg = await rows.first().evaluate((tr) => getComputedStyle(tr).backgroundColor);
      expect(rowBg).not.toBe("rgba(0, 0, 0, 0)");
    });

    test("las filas no urgentes no llevan borde rojo", async ({ page }) => {
      const rows = table(page).locator("tbody tr");
      const count = await rows.count();
      for (let i = 1; i < count; i++) {
        const text = (await rows.nth(i).locator("td").first().innerText()).trim().toLowerCase();
        if (text === "urgente") continue;
        const top = await rows
          .nth(i)
          .locator("td")
          .first()
          .evaluate((td) => getComputedStyle(td).borderTopColor);
        expect(top, `fila ${i}`).not.toBe(P_URGENT[theme]);
      }
    });
  });
}
