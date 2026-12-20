import { expect, test, type Page } from "@playwright/test";

import { appStatus, listRow, openRow, passMfa } from "./helpers";

/* Issue #15 — Clientes (SPEC F-CLI-1, F-CLI-2, RN-05). Usuarios de supabase/seed.sql (solo local). */

const PASSWORD = "flow-dev-123";
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
  await expect(page).not.toHaveURL(/\/login$/);
}

async function createClient(page: Page, name: string, taxId = "") {
  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  const dialog = page.getByRole("dialog", { name: "Nuevo cliente" });
  await dialog.getByLabel("Nombre").fill(name);
  await dialog.getByLabel("CIF/NIF").fill(taxId);
  await dialog.getByRole("button", { name: "Crear cliente" }).click();
  return dialog;
}

async function search(page: Page, q: string, status: "Activos" | "Inactivos" | "Todos" = "Activos") {
  await page.getByRole("searchbox", { name: "Buscar" }).fill(q);
  await page.getByLabel("Estado").selectOption({ label: status });
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page).toHaveURL(/[?&]q=/);
}

const row = (page: Page, name: string) => listRow(page, "Clientes", name);
/* #48: las acciones están en el modal de detalle que abre la fila. */
const action = async (page: Page, name: string, label: RegExp) =>
  (await openRow(page, "Clientes", name)).getByRole("button", { name: label }).click();

test.describe("admin", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, "admin@flow.local");
  });

  test("CA-7: el enlace «Clientes» del menú navega y se marca activo", async ({ page }) => {
    await page.getByRole("link", { name: "Clientes" }).click();
    await expect(page).toHaveURL(/\/clients$/);
    await expect(page.getByRole("link", { name: "Clientes" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name: "Clientes" })).toBeVisible();
  });

  test("CA-1: lista de la BD con búsqueda y filtro de estado", async ({ page }) => {
    // #48: lista paginada (6 por página, §6.4); el cliente del seed se localiza con la búsqueda.
    await page.goto("/clients");
    await expect(page.getByRole("list", { name: "Clientes", exact: true }).getByRole("listitem")).not.toHaveCount(0);
    await search(page, "Talleres Guadalquivir");
    await expect(row(page, "Talleres Guadalquivir S.L.")).toBeVisible();
    await search(page, "B00000002");
    await expect(row(page, "Clínica Triana")).toBeVisible();
    await expect(row(page, "Talleres Guadalquivir S.L.")).toHaveCount(0);
    await search(page, "Clínica Triana", "Inactivos");
    await expect(page.getByText("No hay clientes que coincidan con la búsqueda.")).toBeVisible();
  });

  test("CA-2: crear un cliente lo muestra en la lista; CIF/NIF duplicado da error legible", async ({ page }) => {
    const id = uid();
    await page.goto("/clients");
    const dialog = await createClient(page, `E2E Alta ${id}`, `E2E${id}`);
    await expect(dialog).toBeHidden();
    await expect(appStatus(page)).toContainText(`E2E Alta ${id}`);
    await search(page, `E2E Alta ${id}`); // #48: puede caer en otra página
    await expect(row(page, `E2E Alta ${id}`)).toBeVisible();

    const dup = await createClient(page, `E2E Dup ${id}`, `E2E${id}`);
    await expect(dup.getByRole("alert")).toContainText("Ya existe un cliente con este CIF/NIF");
    await expect(dup.getByLabel("Nombre")).toHaveValue(`E2E Dup ${id}`);
  });

  test("CA-3: editar un cliente persiste tras recargar", async ({ page }) => {
    const id = uid();
    await page.goto("/clients");
    await expect(await createClient(page, `E2E Edit ${id}`)).toBeHidden();
    await search(page, `E2E Edit ${id}`);
    await action(page, `E2E Edit ${id}`, /Editar/);
    const dialog = page.getByRole("dialog", { name: "Editar cliente" });
    await dialog.getByLabel("Persona de contacto").fill(`Contacto ${id}`);
    await dialog.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(dialog).toBeHidden();
    await page.reload();
    await expect(row(page, `E2E Edit ${id}`)).toContainText(`Contacto ${id}`);
  });

  test("CA-4: desactivar y reactivar con confirmación; la fila se conserva", async ({ page }) => {
    const id = uid();
    const name = `E2E Baja ${id}`;
    await page.goto("/clients");
    await expect(await createClient(page, name)).toBeHidden();
    await search(page, name);

    await action(page, name, /Desactivar/);
    await page.getByRole("dialog").getByRole("button", { name: "Desactivar" }).click();
    await expect(row(page, name)).toHaveCount(0);

    await search(page, name, "Inactivos");
    await expect(row(page, name)).toContainText("Inactivo");
    await action(page, name, /Reactivar/);
    await page.getByRole("dialog").getByRole("button", { name: "Reactivar" }).click();
    await search(page, name, "Activos");
    await expect(row(page, name)).toContainText("Activo");
  });

  test("F-CLI-1/§6.4: en móvil el nombre largo salta de línea sin recortarse (390) y no hay desborde (320)", async ({ page }) => {
    const name = `E2E Tarjeta ${uid()} con un nombre bastante largo que no cabe en una sola línea S.L.`;
    await page.goto("/clients");
    await expect(await createClient(page, name)).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/clients?q=${encodeURIComponent(name)}`);
    const text = row(page, name).getByRole("button").getByText(name);
    await expect(text).toBeVisible();
    const box = await text.evaluate((el) => ({
      clipped: el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1,
      lines: el.clientHeight / parseFloat(getComputedStyle(el).lineHeight),
    }));
    expect(box.clipped, "nombre sin recortar").toBe(false);
    expect(box.lines, "nombre en varias líneas").toBeGreaterThan(1.5);

    await page.setViewportSize({ width: 320, height: 844 });
    for (const path of [page.url(), "/clients"]) {
      await page.goto(path);
      await expect(page.getByRole("list", { name: "Clientes", exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${path} a 320`).toBeLessThanOrEqual(320);
    }
  });
});

test("CA-5: un técnico que abre /clients es redirigido y el HTML no contiene clientes", async ({ page, context }) => {
  await login(page, "tecnico1@flow.local");
  await page.goto("/clients");
  await expect(page).toHaveURL(/\/my-orders$/);
  const html = await (await context.request.get("/clients", { maxRedirects: 0 })).text();
  for (const leaked of ["Talleres Guadalquivir", "B00000001", "luis@example.com"]) {
    expect(html, leaked).not.toContain(leaked);
  }
});
