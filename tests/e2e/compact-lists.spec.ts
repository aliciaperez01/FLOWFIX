import { expect, test, type Page } from "@playwright/test";

import { waitForHydration, passMfa } from "./helpers";

/*
 * Issue #48 — listas compactas con modal de detalle, paginación (?page=) y filtros plegables en móvil.
 * Las acciones de cada lista se cubren en clients/technicians/users/work-orders.spec.ts; el acotado de
 * página, en tests/unit/pagination.test.ts y activity.spec.ts.
 * /clients son tarjetas altas (ARCHITECTURE §6.4): 6 por página y con scroll vertical permitido a 1280×900.
 */

const PASSWORD = "flow-dev-123";

const LISTS = [
  { path: "/work-orders", list: "Órdenes de trabajo" },
  { path: "/clients", list: "Clientes" },
  { path: "/technicians", list: "Técnicos" },
  { path: "/users", list: "Usuarios" },
  { path: "/activity", list: "Registro de actividad" },
] as const;

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@flow.local");
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
  await expect(page).toHaveURL(/\/dashboard$/);
}

const rows = (page: Page, list: string) => page.getByRole("list", { name: list, exact: true }).getByRole("listitem");

test("CA-1/CA-2/CA-4: filas compactas sin scroll a 1280×900 (salvo /clients), filtros en una fila / plegados a 390, sin desbordes en claro y oscuro", async ({ page }) => {
  test.slow(); // 5 rutas × 2 anchos × 2 temas
  await login(page);

  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: width === 1280 ? 900 : 844 });
      for (const { path, list } of LISTS) {
        const where = `${path} ${theme} ${width}px`;
        await page.goto(path);
        await waitForHydration(page);

        const items = rows(page, list);
        expect(await items.count(), `${where}: filas`).toBeGreaterThan(0);
        const max = path === "/clients" ? 6 : 10;
        expect(await items.count(), `${where}: ≤ ${max} filas`).toBeLessThanOrEqual(max);
        // Sin controles anidados en el botón de la fila.
        expect(await page.locator("li button :is(button, a, input, select)").count(), `${where}: anidados`).toBe(0);
        const size = await page.evaluate(() => ({
          w: document.documentElement.scrollWidth,
          h: document.documentElement.scrollHeight,
          vw: window.innerWidth,
          vh: window.innerHeight,
        }));
        expect(size.w, `${where}: sin desborde horizontal`).toBeLessThanOrEqual(size.vw);

        const form = page.getByRole("search");
        const toggle = form.getByRole("button", { name: /^Filtros/ });
        const fields = form.locator("input:not([type=hidden]), select, button[type=submit]");
        if (width === 1280) {
          if (path !== "/clients") expect(size.h, `${where}: sin scroll vertical`).toBeLessThanOrEqual(size.vh);
          await expect(toggle, where).toBeHidden();
          const tops = await fields.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().bottom)));
          expect(tops.length, where).toBeGreaterThan(1);
          expect(Math.max(...tops) - Math.min(...tops), `${where}: filtros en una fila`).toBeLessThanOrEqual(2);
        } else {
          await expect(toggle, where).toBeVisible();
          await expect(toggle, where).toHaveAttribute("aria-expanded", "false");
          await expect(fields.first(), `${where}: campos plegados`).toBeHidden();
        }
      }
    }
  }
});

test("CA-2: a 390 el botón «Filtros» abre el panel; el filtro va a la URL y queda como chip con el panel cerrado", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto("/clients");
  await waitForHydration(page);
  const form = page.getByRole("search");
  const toggle = form.getByRole("button", { name: /^Filtros/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await form.getByLabel("Estado").selectOption("all");
  await form.getByRole("button", { name: "Buscar" }).click();
  await expect(page).toHaveURL(/[?&]status=all/);
  await waitForHydration(page);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toContainText("1");
  await expect(form.getByLabel("Estado")).toBeHidden();
  await expect(form.getByRole("link", { name: "Quitar filtros" })).toBeVisible(); // chips visibles con el panel cerrado
  await expect(form.getByRole("link", { name: /Todos/ })).toBeVisible();
});

test("CA-3: cada fila abre un diálogo con nombre; Escape lo cierra y el foco vuelve a la fila", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);
  for (const { path, list } of LISTS) {
    await page.goto(path);
    await waitForHydration(page);
    const trigger = rows(page, list).first().getByRole("button").first();
    const label = (await trigger.innerText()).trim();
    await trigger.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog, path).toBeVisible();
    await expect(dialog.getByRole("heading").first(), path).toContainText(label.slice(0, 20));
    expect(await dialog.getAttribute("aria-labelledby"), `${path}: nombre accesible`).toBeTruthy();
    await page.keyboard.press("Escape");
    await expect(dialog, path).toBeHidden();
    await expect(trigger, `${path}: foco vuelve a la fila`).toBeFocused();
  }
  // Las páginas de detalle siguen enlazadas desde el modal de la orden.
  await page.goto("/work-orders");
  await waitForHydration(page);
  await rows(page, "Órdenes de trabajo").first().getByRole("button").first().click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Abrir la página de la orden" })).toHaveAttribute(
    "href",
    /^\/work-orders\/[0-9a-f-]{36}$/,
  );
});

test("CA-5: una página fuera de rango se acota a la última y conserva los filtros", async ({ page }) => {
  await login(page);
  await page.goto("/clients?status=all&page=999");
  const pager = page.getByRole("navigation", { name: "Paginación de clientes" });
  await expect(pager).toContainText(/Página (\d+) de \1(?!\d)/);
  await expect(page.getByLabel("Estado")).toHaveValue("all");
  await expect(rows(page, "Clientes").first()).toBeVisible();
  await expect(pager.getByRole("link", { name: "Anterior" })).toHaveAttribute("href", /status=all/);
});
