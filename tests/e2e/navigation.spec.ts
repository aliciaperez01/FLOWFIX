import { expect, test, type Page } from "@playwright/test";

import { waitForHydration } from "./helpers";

/* CA-4 (Issue #7) y §6.4 «Navegación lateral»: 224px ↔ 68px, ≤ 760px empieza plegada. */

const SECTIONS = ["Órdenes", "Planificación", "Clientes", "Técnicos", "Actividad"];
const EXPANDED_W = 224;
const COLLAPSED_W = 68;

const sidebar = (page: Page) => page.getByRole("complementary", { name: "Menú lateral" });
const toggleButton = (page: Page) =>
  sidebar(page).getByRole("button", { name: /(Plegar|Desplegar) menú/ });
const nav = (page: Page) => page.getByRole("navigation", { name: "Navegación principal" });

async function sidebarWidth(page: Page) {
  return sidebar(page).evaluate((el) => Math.round(el.getBoundingClientRect().width));
}

async function expectAccessibleNames(page: Page) {
  for (const name of SECTIONS) {
    const link = nav(page).getByRole("link", { name: new RegExp(name) });
    await expect(link).toHaveCount(1);
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("title", new RegExp(name));
  }
}

test.describe("escritorio (1280px)", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("empieza desplegada y se pliega/despliega con aria-expanded", async ({ page }) => {
    await page.goto("/guia-estilo");
    await waitForHydration(page);

    const btn = toggleButton(page);
    await expect(btn).toHaveAttribute("aria-expanded", "true");
    await expect(btn).toHaveAccessibleName("Plegar menú");
    await expect.poll(() => sidebarWidth(page)).toBe(EXPANDED_W);
    await expectAccessibleNames(page);

    await btn.click();
    await expect(btn).toHaveAttribute("aria-expanded", "false");
    await expect(btn).toHaveAccessibleName("Desplegar menú");
    await expect.poll(() => sidebarWidth(page)).toBe(COLLAPSED_W);
    // Plegada: nombres accesibles y title conservados
    await expectAccessibleNames(page);

    await btn.click();
    await expect(btn).toHaveAttribute("aria-expanded", "true");
    await expect.poll(() => sidebarWidth(page)).toBe(EXPANDED_W);
  });

  test("el botón de plegar funciona con teclado", async ({ page }) => {
    await page.goto("/guia-estilo");
    await waitForHydration(page);
    const btn = toggleButton(page);
    await btn.focus();
    await page.keyboard.press("Enter");
    await expect(btn).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Space");
    await expect(btn).toHaveAttribute("aria-expanded", "true");
  });

  test("la sección activa se marca con aria-current", async ({ page }) => {
    await page.goto("/guia-estilo");
    await waitForHydration(page);
    await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(1);
  });
});

for (const width of [760, 390]) {
  test.describe(`pantalla estrecha (${width}px)`, () => {
    test.use({ viewport: { width, height: 800 } });

    test("empieza plegada, con nombres accesibles, y se puede desplegar", async ({ page }) => {
      await page.goto("/guia-estilo");
      await waitForHydration(page);
      const btn = toggleButton(page);
      await expect(btn).toHaveAttribute("aria-expanded", "false");
      await expect.poll(() => sidebarWidth(page)).toBe(COLLAPSED_W);
      await expectAccessibleNames(page);

      await btn.click();
      await expect(btn).toHaveAttribute("aria-expanded", "true");
      await expect.poll(() => sidebarWidth(page)).toBe(EXPANDED_W);
    });

    test("ya está plegada antes de hidratar (sin salto)", async ({ page, context }) => {
      await context.route("**/_next/static/**/*.js", (route) => route.abort());
      await page.goto("/guia-estilo");
      expect(await sidebarWidth(page)).toBe(COLLAPSED_W);
    });
  });
}

test.describe("justo por encima del límite (761px)", () => {
  test.use({ viewport: { width: 761, height: 800 } });

  test("empieza desplegada", async ({ page }) => {
    await page.goto("/guia-estilo");
    await waitForHydration(page);
    await expect(toggleButton(page)).toHaveAttribute("aria-expanded", "true");
    await expect.poll(() => sidebarWidth(page)).toBe(EXPANDED_W);
  });
});

/* §6.5 (Issue #120): en móvil el menú va por encima y se pliega al entrar en una sección, también en la actual. */
test("móvil: el menú desplegado no empuja el contenido y se pliega al acceder a una sección", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByLabel("Email").fill("tecnico1@flow.local");
  await page.getByLabel("Contraseña").fill("flow-dev-123");
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(/\/my-orders$/);
  await waitForHydration(page);
  const btn = toggleButton(page);
  // Next conserva oculta la página anterior (/login), con su propio #contenido: se mide el visible.
  const content = page.locator("#contenido").filter({ visible: true });
  const contentBox = () => content.evaluate((el) => {
    const { left, width } = el.getBoundingClientRect();
    return { left: Math.round(left), width: Math.round(width) };
  });
  const before = await contentBox();

  for (const [name, url] of [["Avisos", /\/my-orders\/notifications$/], ["Avisos", /\/my-orders\/notifications$/], ["Tareas pendientes", /\/my-orders$/]] as const) {
    await btn.click();
    await expect(btn).toHaveAttribute("aria-expanded", "true");
    await expect.poll(() => sidebarWidth(page)).toBe(EXPANDED_W);
    await expect.poll(contentBox).toEqual(before);
    await expect(content).toHaveAttribute("inert", "");
    await nav(page).getByRole("link", { name: new RegExp(name) }).click();
    await expect(page).toHaveURL(url);
    await waitForHydration(page);
    await expect(btn).toHaveAttribute("aria-expanded", "false");
    await expect(content).not.toHaveAttribute("inert");
  }
});

/* A-01 (Issue #120): con el menú desplegado en móvil, el contenido no recibe el foco y Escape lo pliega. */
test("móvil con el menú desplegado: el foco no entra en el contenido y Escape pliega el menú", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/guia-estilo");
  await waitForHydration(page);
  const btn = toggleButton(page);
  const focusInContent = () => page.evaluate(() => !!document.activeElement?.closest("#contenido"));
  await btn.focus();
  await page.keyboard.press("Enter");
  await expect(btn).toHaveAttribute("aria-expanded", "true");
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press("Tab");
    expect(await focusInContent(), `foco en el contenido tras ${i + 1} Tab`).toBe(false);
  }

  await nav(page).getByRole("link", { name: /Clientes/ }).focus();
  await page.keyboard.press("Escape");
  await expect(btn).toHaveAttribute("aria-expanded", "false");
  await expect(btn).toHaveAccessibleName("Desplegar menú");
  await expect(btn).toBeFocused();
  // Plegado, el contenido vuelve a ser alcanzable.
  await page.locator("#contenido").getByRole("button").first().focus();
  expect(await focusInContent()).toBe(true);
});
