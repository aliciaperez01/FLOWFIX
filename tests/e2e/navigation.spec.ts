import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { createOrder, SEED, signIn } from "../integration/helpers";
import { gotoWithSystemTheme, passMfa, THEMES, waitForHydration } from "./helpers";
import { resetRateLimits } from "./rate-limits";

/* CA-4 (Issue #7) y §6.4 «Navegación lateral»: 224px ↔ 68px, ≤ 760px empieza plegada. */

const SECTIONS = ["Órdenes", "Planificación", "Clientes", "Técnicos", "Actividad"];
const EXPANDED_W = 224;
const COLLAPSED_W = 68;
const SHOTS = process.env.NAV_SHOTS; // carpeta de capturas (opcional)

// Issue #99: contadores de RN-13 a cero antes del spec.
test.beforeAll(resetRateLimits);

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

const PASSWORD = "flow-dev-123";

async function login(page: Page, email: string, home: RegExp) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
  await expect(page).toHaveURL(home);
  await waitForHydration(page);
}

/* El botón del menú de la pantalla: el del carril (admin) o el de la barra superior (técnico, #132). */
const menuButton = (page: Page) => page.getByRole("button", { name: /^(Plegar|Desplegar) menú/ });
const topbar = (page: Page) => page.locator(".flow-topbar");
// Next conserva oculta la página anterior, con su propio #contenido: se usa el visible.
const visibleContent = (page: Page) => page.locator("#contenido").filter({ visible: true });
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/* §6.4 (Issues #120 y #132): en móvil el menú va por encima y se pliega al entrar en una sección, también en la actual. */
for (const { role, email, home, openWidth, visits } of [
  {
    role: "admin", email: "admin@flow.local", home: /\/dashboard$/, openWidth: EXPANDED_W,
    visits: [["Clientes", /\/clients$/], ["Clientes", /\/clients$/], ["Panel", /\/dashboard$/]],
  },
  {
    role: "técnico", email: "tecnico1@flow.local", home: /\/my-orders$/, openWidth: COLLAPSED_W,
    visits: [["Avisos", /\/my-orders\/notifications$/], ["Avisos", /\/my-orders\/notifications$/], ["Tareas pendientes", /\/my-orders$/]],
  },
] as const) {
  test(`móvil (${role}): el menú desplegado no empuja el contenido y se pliega al acceder a una sección`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page, email, home);
    const btn = menuButton(page);
    const content = visibleContent(page);
    const contentBox = () => content.evaluate((el) => {
      const { left, width } = el.getBoundingClientRect();
      return { left: Math.round(left), width: Math.round(width) };
    });
    const before = await contentBox();
    // Plegado: carril de 68 px para el admin; el técnico no tiene carril y el contenido ocupa todo el ancho.
    expect(before).toEqual(role === "admin" ? { left: COLLAPSED_W, width: 390 - COLLAPSED_W } : { left: 0, width: 390 });
    await expect(topbar(page)).toBeVisible({ visible: role !== "admin" });

    for (const [name, url] of visits) {
      await btn.click();
      await expect(btn).toHaveAttribute("aria-expanded", "true");
      await expect.poll(() => sidebarWidth(page)).toBe(openWidth);
      await expect.poll(contentBox).toEqual(before);
      await expect(content).toHaveAttribute("inert", "");
      await nav(page).getByRole("link", { name: new RegExp(name) }).click();
      await expect(page).toHaveURL(url);
      await waitForHydration(page);
      await expect(btn).toHaveAttribute("aria-expanded", "false");
      await expect(content).not.toHaveAttribute("inert");
    }
  });
}

/* §6.4 «Técnico en móvil» (Issue #132). */
test.describe("técnico en móvil: barra superior y menú oculto", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("oculto del todo; abierto, solo iconos de 44 px con nombre; se cierra al tocar fuera y con Escape; en escritorio no cambia", async ({ page }) => {
    await login(page, "tecnico1@flow.local", /\/my-orders$/);
    const btn = menuButton(page);
    await expect(btn).toHaveCount(1);
    await expect(btn).toHaveAttribute("aria-expanded", "false");
    expect((await btn.boundingBox())!.x).toBeLessThan(16);
    await expect(sidebar(page)).toHaveCount(0); // ni visible ni en el árbol de accesibilidad
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest(".flow-side"))).toBe(false);

    const content = visibleContent(page);
    const open = async () => {
      await btn.click();
      await expect(sidebar(page)).toBeVisible();
      await expect.poll(() => sidebar(page).evaluate((el) => Math.round(el.getBoundingClientRect().left))).toBe(0);
      await expect(content).toHaveAttribute("inert", "");
    };
    await open();
    for (const item of [
      nav(page).getByRole("link", { name: "Tareas pendientes" }),
      nav(page).getByRole("link", { name: /^Avisos/ }),
      sidebar(page).locator('[data-slot="theme-toggle"]'),
      sidebar(page).getByRole("button", { name: "Cerrar sesión" }),
    ]) {
      await expect(item).toBeVisible();
      await expect(item).toHaveAccessibleName(/\S/);
      await expect(item).toHaveAttribute("title", /\S/);
      const box = (await item.boundingBox())!;
      expect(Math.min(box.width, box.height), await item.innerText()).toBeGreaterThanOrEqual(44);
    }
    // Solo iconos: ningún nombre ocupa sitio a la vista.
    for (const label of await sidebar(page).locator(".flow-side-label").all()) {
      expect((await label.boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
    }

    await page.mouse.click(300, 500);
    await expect(btn).toHaveAttribute("aria-expanded", "false");
    await expect(sidebar(page)).toHaveCount(0);
    await expect(btn).toBeFocused();
    await open();
    await nav(page).getByRole("link", { name: /^Avisos/ }).focus();
    await page.keyboard.press("Escape");
    await expect(sidebar(page)).toHaveCount(0);
    await expect(btn).toBeFocused();
    await expect(content).not.toHaveAttribute("inert");

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(topbar(page)).toBeHidden();
    await expect.poll(() => sidebarWidth(page)).toBe(EXPANDED_W);
    await expect(nav(page).getByText("Tareas pendientes")).toBeVisible();
  });

  test("barra fija, sin scroll horizontal a 320 y 390 (texto al 200 %), diálogo por encima y axe con el menú abierto", async ({ page }) => {
    test.slow();
    const id = await createOrder(await signIn("admin@flow.local"), { status: "assigned", technician_id: SEED.tech1 });
    await login(page, "tecnico1@flow.local", /\/my-orders$/);
    const btn = menuButton(page);

    await page.evaluate(() => window.scrollTo(0, 400));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect((await topbar(page).boundingBox())!.y).toBe(0);

    for (const theme of THEMES) {
      await gotoWithSystemTheme(page, "/my-orders", theme);
      await btn.click();
      await expect(sidebar(page)).toBeVisible();
      await page.waitForTimeout(250); // transición de entrada (180 ms)
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), theme).toEqual([]);
      if (SHOTS && theme === "dark") await page.screenshot({ path: `${SHOTS}/testing-tecnico-390-oscuro.png` });
    }

    for (const path of ["/my-orders", "/my-orders/notifications", `/my-orders/${id}`]) {
      await page.goto(path);
      await waitForHydration(page);
      for (const [width, size] of [[320, 100], [390, 100], [390, 200]] as const) {
        const label = `${path} a ${width} con texto al ${size} %`;
        await page.setViewportSize({ width, height: 844 });
        if (size === 200) await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
        expect(await overflow(page), label).toBe(0);
        await btn.click();
        await page.waitForTimeout(250);
        expect(await overflow(page), `${label}, menú abierto`).toBe(0);
        // Nada de la barra ni del menú se sale por la derecha (aunque al ser fijos no generen scroll).
        const spilled = await page.locator(".flow-topbar *, .flow-side *").evaluateAll((els) =>
          els.filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1).map((el) => el.outerHTML.slice(0, 80)));
        expect(spilled, label).toEqual([]);
        await page.keyboard.press("Escape");
        await expect(btn).toHaveAttribute("aria-expanded", "false");
      }
    }

    await page.reload();
    await waitForHydration(page);
    await page.getByRole("button", { name: "Iniciar orden" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(300);
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(844);
    // El velo del diálogo tapa la barra: lo que se toca sobre el botón de menú no es la barra.
    expect(await page.evaluate(() => !!document.elementFromPoint(20, 20)?.closest(".flow-topbar"))).toBe(false);
  });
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
