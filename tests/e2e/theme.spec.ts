import { expect, test } from "@playwright/test";

import { BG_RGB, bodyBg, gotoWithSystemTheme, isHydrated, THEMES, waitForHydration } from "./helpers";

/* CA-3 (Issue #7) y §6.4 «Interruptor de tema». */

const STORAGE_KEY_PATTERN = /flow|theme/i;

for (const path of ["/login", "/guia-estilo"]) {
  for (const theme of THEMES) {
    test(`${path}: sin elección guardada sigue al sistema (${theme})`, async ({ page }) => {
      await gotoWithSystemTheme(page, path, theme);
      expect(await bodyBg(page)).toBe(BG_RGB[theme]);
      await expect(page.getByRole("button", { name: "Modo oscuro" })).toHaveAttribute(
        "aria-pressed",
        theme === "dark" ? "true" : "false",
      );
    });
  }
}

test("sin elección guardada, cambiar la preferencia del sistema cambia el tema", async ({ page }) => {
  await gotoWithSystemTheme(page, "/login", "light");
  expect(await bodyBg(page)).toBe(BG_RGB.light);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => bodyBg(page)).toBe(BG_RGB.dark);
  await expect(page.getByRole("button", { name: "Modo oscuro" })).toHaveAttribute("aria-pressed", "true");
});

for (const system of THEMES) {
  const other = system === "light" ? "dark" : "light";

  test(`el interruptor cambia el tema y persiste al recargar (sistema ${system})`, async ({ page }) => {
    await gotoWithSystemTheme(page, "/login", system);
    const toggle = page.getByRole("button", { name: "Modo oscuro" });

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", other === "dark" ? "true" : "false");
    await expect.poll(() => bodyBg(page)).toBe(BG_RGB[other]);

    // La elección se guarda en el navegador
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    expect(stored).toMatch(STORAGE_KEY_PATTERN);

    await page.reload();
    await waitForHydration(page);
    await expect(toggle).toHaveAttribute("aria-pressed", other === "dark" ? "true" : "false");
    expect(await bodyBg(page)).toBe(BG_RGB[other]);

    // La elección persiste también en otra página
    await page.goto("/guia-estilo");
    await waitForHydration(page);
    expect(await bodyBg(page)).toBe(BG_RGB[other]);

    // Volver a pulsar devuelve el tema original
    await page.getByRole("button", { name: "Modo oscuro" }).click();
    await expect.poll(() => bodyBg(page)).toBe(BG_RGB[system]);
  });
}

test("el interruptor funciona con teclado (Espacio y Enter)", async ({ page }) => {
  await gotoWithSystemTheme(page, "/login", "light");
  const toggle = page.getByRole("button", { name: "Modo oscuro" });
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
});

test.describe("sin parpadeo: el tema se aplica antes de hidratar", () => {
  test("el HTML inicial lleva en <head> un script que aplica data-theme", async ({ request }) => {
    const html = await (await request.get("/login")).text();
    const head = html.slice(0, html.indexOf("</head>"));
    const inline = [...head.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(inline.some((s) => s.includes("localStorage") && s.includes("data-theme"))).toBe(true);
  });

  for (const theme of THEMES) {
    test(`elección guardada «${theme}» aplicada sin JavaScript de React (sistema contrario)`, async ({
      page,
      context,
    }) => {
      await page.emulateMedia({ colorScheme: theme === "dark" ? "light" : "dark" });

      // 1.ª visita con JS completo: la app guarda la elección con su propia clave
      await page.goto("/login");
      await waitForHydration(page);
      await page.getByRole("button", { name: "Modo oscuro" }).click();
      await expect.poll(() => bodyBg(page)).toBe(BG_RGB[theme]);

      // 2.ª visita con los bundles de Next bloqueados: React no hidrata; solo corre el script inline
      await context.route("**/_next/static/**/*.js", (route) => route.abort());
      await page.goto("/login");
      const hydrated = await isHydrated(page);
      expect(hydrated, "React no debería haber hidratado").toBe(false);
      expect(await page.evaluate(() => document.documentElement.getAttribute("data-theme"))).toBe(theme);
      expect(await bodyBg(page)).toBe(BG_RGB[theme]);
    });

    test(`sin elección guardada, el CSS aplica el tema del sistema sin JavaScript (${theme})`, async ({
      page,
      context,
    }) => {
      await context.route("**/_next/static/**/*.js", (route) => route.abort());
      await page.emulateMedia({ colorScheme: theme });
      await page.goto("/login");
      expect(await bodyBg(page)).toBe(BG_RGB[theme]);
    });
  }
});
