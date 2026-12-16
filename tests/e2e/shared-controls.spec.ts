import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { BG_RGB, bodyBg, listRow, waitForHydration, passMfa } from "./helpers";

/* Issue #40 — controles comunes: filtros, tema en el menú lateral y nombres recortados con tooltip. */

const PASSWORD = "flow-dev-123";
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function login(page: Page, email = "admin@flow.local") {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
  await expect(page).not.toHaveURL(/\/login$/);
}

async function expectNoAxe(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).include("main").analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), label).toEqual([]);
}

async function noPageOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
}

test("CA-1: filtros comunes con contador, chips y «Quitar filtros» solo si hay filtros", async ({ page }) => {
  test.slow(); // recorre 6 rutas; en next dev cada una se compila la primera vez
  await login(page);

  // Mismo componente y mismos estilos/estados en todos los formularios de filtro
  const selectClasses = new Set<string>();
  for (const path of ["/clients", "/technicians", "/users", "/work-orders", "/activity"]) {
    await page.goto(path);
    const form = page.getByRole("search");
    await expect(form, `${path}: formulario de filtros`).toHaveCount(1);
    await expect(form.getByRole("link", { name: "Quitar filtros" }), `${path}: sin filtros activos`).toHaveCount(0);
    await expect(form.getByText(/filtros? activos?/), path).toHaveCount(0);
    const select = form.locator("select").first();
    selectClasses.add((await select.getAttribute("class")) ?? "");
    // Foco: anillo visible
    await select.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    expect(await select.evaluate((el) => getComputedStyle(el).boxShadow), `${path}: anillo de foco`).not.toBe("none");
  }
  expect(selectClasses.size, "todos los selects de filtro comparten clases").toBe(1);

  // Control segmentado de Planificación: opción activa marcada
  await page.goto("/planning");
  await expect(
    page.getByRole("navigation", { name: "Vista de planificación" }).locator('[aria-current="page"]'),
  ).toHaveCount(1);

  // Dos filtros activos → contador, chips y quitar de uno en uno
  await page.goto("/work-orders?status=pending&priority=urgent");
  await waitForHydration(page);
  const form = page.getByRole("search", { name: "Filtrar órdenes" });
  await expect(form.getByText("filtros activos")).toBeVisible();
  await expect(form.getByRole("link", { name: /^Quitar filtro / })).toHaveCount(2);
  await expectNoAxe(page, "/work-orders con filtros");

  await form.getByRole("link", { name: /^Quitar filtro Estado/ }).click();
  await expect(page).toHaveURL(/\/work-orders\?priority=urgent$/);
  await expect(form.getByText("filtro activo", { exact: true })).toBeVisible();
  await expect(form.getByRole("link", { name: /^Quitar filtro / })).toHaveCount(1);

  await form.getByRole("link", { name: "Quitar filtros" }).click();
  await expect(page).toHaveURL(/\/work-orders$/);
  await expect(form.getByRole("link", { name: "Quitar filtros" })).toHaveCount(0);
});

test("CA-2: el tema se cambia bajo «Actividad», funciona plegado y persiste al recargar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: "light" });
  await login(page);
  await page.goto("/dashboard");
  await waitForHydration(page);

  const sidebar = page.getByRole("complementary", { name: "Menú lateral" });
  const toggles = page.getByRole("button", { name: "Modo oscuro" });
  await expect(toggles, "un solo selector de tema en el shell").toHaveCount(1);
  await expect(sidebar.getByRole("button", { name: "Modo oscuro" })).toHaveCount(1);

  // Va después de «Actividad» en el menú
  const after = await page.evaluate(() => {
    const link = [...document.querySelectorAll("aside a")].find((a) => a.textContent?.trim() === "Actividad");
    const button = document.querySelector('aside [data-slot="theme-toggle"]');
    return !!link && !!button && !!(link.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(after, "el interruptor va bajo «Actividad»").toBe(true);

  // #51 (interruptor neomórfico): con Tab recibe foco visible y conserva aria-pressed.
  const themeToggle = sidebar.getByRole("button", { name: "Modo oscuro" });
  const look = () => themeToggle.evaluate((el) => {
    const s = getComputedStyle(el);
    return { visible: el.matches(":focus-visible"), outline: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0 ? `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}` : "none", shadow: s.boxShadow };
  });
  const idle = await look();
  await sidebar.getByRole("link", { name: "Actividad" }).focus();
  await page.keyboard.press("Tab");
  await expect(themeToggle).toBeFocused();
  const ring = await look();
  expect(ring.visible, ":focus-visible con teclado").toBe(true);
  expect(ring.outline !== "none" || ring.shadow !== idle.shadow, `anillo de foco visible ${JSON.stringify({ idle, ring })}`).toBe(true);
  await expect(themeToggle).toHaveAttribute("aria-pressed", "false");
  await page.mouse.click(5, 5); // quitar el foco antes de seguir

  // Plegado
  await sidebar.getByRole("button", { name: "Plegar menú" }).click();
  await expect(sidebar.getByRole("button", { name: "Desplegar menú" })).toBeVisible();
  const toggle = sidebar.getByRole("button", { name: "Modo oscuro" });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => bodyBg(page)).toBe(BG_RGB.dark);

  await page.reload();
  await waitForHydration(page);
  await expect(page.getByRole("button", { name: "Modo oscuro" })).toHaveAttribute("aria-pressed", "true");
  expect(await bodyBg(page)).toBe(BG_RGB.dark);
});

test("CA-3/CA-4: nombres largos recortados con tooltip (ratón y foco), sin desbordes en claro/oscuro", async ({ page }) => {
  test.slow(); // 12 cargas de página (3 rutas × 2 anchos × 2 temas)
  await page.setViewportSize({ width: 1280, height: 800 });
  await login(page);

  // #48: la columna del nombre es más ancha que la de la tabla anterior; el nombre sigue sin caber (≤ 200).
  const longName = `Cliente de nombre extraordinariamente largo para probar el recorte ${Date.now().toString(36)} de la lista compacta con muchas más palabras de las que caben S.L.`;
  await page.goto("/clients");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  const dialog = page.getByRole("dialog", { name: "Nuevo cliente" });
  await dialog.getByLabel("Nombre").fill(longName);
  await dialog.getByRole("button", { name: "Crear cliente" }).click();
  await expect(dialog).toBeHidden();

  await page.goto(`/clients?q=${encodeURIComponent(longName.slice(0, 60))}`);
  await waitForHydration(page);
  const name = listRow(page, "Clientes", longName).locator('[data-slot="tooltip-trigger"]').first();
  await expect(name).toBeVisible();
  expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth), "el nombre se recorta").toBe(true);
  expect(await name.evaluate((el) => getComputedStyle(el).textOverflow)).toBe("ellipsis");

  const tooltip = page.getByRole("tooltip");
  await name.hover();
  await expect(tooltip).toContainText(longName);
  // Varios movimientos: Radix cierra al salir de la zona de gracia entre disparador y tooltip
  await page.mouse.move(0, 0, { steps: 5 });
  await expect(tooltip).toHaveCount(0);

  // Teclado (#48: el nombre está dentro del botón de la fila): el foco de teclado en el botón abre el tooltip,
  // y el texto no añade una segunda parada de tabulación.
  await expect(name).not.toHaveAttribute("tabindex", "0");
  await page.getByRole("button", { name: "Buscar" }).focus();
  await page.keyboard.press("Shift");
  await name.locator("xpath=ancestor::button[1]").focus();
  await expect(tooltip).toContainText(longName);
  await page.keyboard.press("Escape");

  // Un nombre corto no se recorta ni muestra tooltip
  await page.goto("/clients");
  await waitForHydration(page);
  const shortName = page.getByRole("list", { name: "Clientes", exact: true }).getByRole("listitem").first().locator('[data-slot="tooltip-trigger"]').first();
  expect(await shortName.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false);
  await expect(shortName).not.toHaveAttribute("tabindex", "0");
  await shortName.hover();
  await page.waitForTimeout(800);
  await expect(tooltip).toHaveCount(0);

  // Sin desbordes de página a 1280 y 390, claro y oscuro (nombre largo en la lista y en el panel)
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of [`/clients?q=${encodeURIComponent(longName.slice(0, 60))}`, "/work-orders", "/dashboard"]) {
        await page.goto(path);
        await waitForHydration(page);
        expect(await noPageOverflow(page), `${path} ${theme} ${width}px sin desborde`).toBe(true);
      }
    }
    await expectNoAxe(page, `/dashboard ${theme} 390px`);
  }
});
