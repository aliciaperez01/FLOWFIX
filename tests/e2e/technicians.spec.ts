import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { serviceClient } from "../integration/helpers";
import { appStatus, listRow, openRow, passMfa } from "./helpers";

/*
 * Issue #17 — Técnicos (SPEC F-TEC-1 sin alta, F-TEC-2, RN-05). Usuarios de supabase/seed.sql (solo local).
 * Los técnicos que se editan o desactivan se crean aquí (service role, Supabase local): el seed solo se lee.
 */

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

async function seedTechnician(name: string) {
  const db = serviceClient();
  const { data: user, error } = await db.auth.admin.createUser({
    email: `e2e-tec-${randomUUID()}@flow.local`,
    password: `Aa1!${randomUUID()}`,
    email_confirm: true,
  });
  if (error || !user.user) throw new Error(`crear usuario: ${error?.message}`);
  await db.from("profiles").insert({ id: user.user.id, full_name: name, role: "technician" }).throwOnError();
  await db.from("technicians").insert({ profile_id: user.user.id, specialty: "E2E" }).throwOnError();
}

async function search(page: Page, q: string, status: "Activos" | "Inactivos" | "Todos" = "Activos") {
  await page.getByRole("searchbox", { name: "Buscar" }).fill(q);
  await page.getByLabel("Estado").selectOption({ label: status });
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page).toHaveURL(/[?&]q=/);
}

const row = (page: Page, name: string) => listRow(page, "Técnicos", name);
/* #48: las acciones y el detalle completo están en el modal que abre la fila. */
const detail = (page: Page, name: string) => openRow(page, "Técnicos", name);
const action = async (page: Page, name: string, label: RegExp) =>
  (await detail(page, name)).getByRole("button", { name: label }).click();

test.describe("admin", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, "admin@flow.local");
  });

  test("CA-6: el enlace «Técnicos» del menú navega y se marca activo", async ({ page }) => {
    await page.getByRole("link", { name: "Técnicos" }).click();
    await expect(page).toHaveURL(/\/technicians$/);
    await expect(page.getByRole("link", { name: "Técnicos" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name: "Técnicos" })).toBeVisible();
  });

  test("CA-1: lista de la BD con nombre, búsqueda y filtro de estado", async ({ page }) => {
    // #48: lista paginada; los técnicos del seed se localizan con la búsqueda.
    await page.goto(`/technicians?q=${encodeURIComponent("Técnic")}`);
    await expect(row(page, "Tomás Técnico")).toContainText("Climatización");
    await expect(row(page, "Teresa Técnica")).toContainText("600000002");
    await search(page, "electricidad");
    await expect(row(page, "Teresa Técnica")).toBeVisible();
    await expect(row(page, "Tomás Técnico")).toHaveCount(0);
    await search(page, "Teresa Técnica", "Inactivos");
    await expect(row(page, "Teresa Técnica")).toHaveCount(0);
  });

  test("CA-2: editar nombre, teléfono y especialidad persiste tras recargar", async ({ page }) => {
    const id = uid();
    await seedTechnician(`E2E Tec ${id}`);
    await page.goto(`/technicians?q=${id}`);
    await action(page, `E2E Tec ${id}`, /Editar/);
    const dialog = page.getByRole("dialog", { name: "Editar técnico" });
    await dialog.getByLabel("Nombre").fill(`E2E Editado ${id}`);
    await dialog.getByLabel("Teléfono").fill("622000111");
    await dialog.getByLabel("Especialidad").fill(`Gas ${id}`);
    await dialog.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(dialog).toBeHidden();
    await expect(appStatus(page)).toContainText(`E2E Editado ${id}`);
    await page.reload();
    await expect(row(page, `E2E Editado ${id}`)).toContainText("622000111");
    await expect(row(page, `E2E Editado ${id}`)).toContainText(`Gas ${id}`);
  });

  test("CA-3: desactivar y reactivar con confirmación; la fila se conserva", async ({ page }) => {
    const name = `E2E Baja ${uid()}`;
    await seedTechnician(name);
    await page.goto(`/technicians?q=${encodeURIComponent(name)}`);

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
});

test("CA-4: un técnico que abre /technicians es redirigido y el HTML no contiene datos de otros técnicos", async ({ page, context }) => {
  await login(page, "tecnico1@flow.local");
  await page.goto("/technicians");
  await expect(page).toHaveURL(/\/my-orders$/);
  const html = await (await context.request.get("/technicians", { maxRedirects: 0 })).text();
  for (const leaked of ["Teresa Técnica", "600000002", "Electricidad", "00000000-0000-4000-b000-000000000002"]) {
    expect(html, leaked).not.toContain(leaked);
  }
});
