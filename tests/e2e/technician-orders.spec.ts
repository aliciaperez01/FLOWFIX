import { expect, test, type Page } from "@playwright/test";
import { passMfa } from "./helpers";

import { shiftSlot, signIn } from "../integration/helpers";

/*
 * Issue #23 — Vista del técnico (F-OT-4, F-OT-5, RN-05). Usuarios de supabase/seed.sql (solo local).
 * Órdenes propias creadas aquí con títulos únicos. Reglas (RN-02..05, transiciones, marcas de tiempo)
 * en tests/integration/technician-orders.test.ts. Admin en /my-orders → /dashboard: tests/e2e/auth.spec.ts.
 */

const PASSWORD = "flow-dev-123";
const CLIENT = "00000000-0000-4000-c000-000000000001";
const CLIENT_NAME = "Talleres Guadalquivir S.L.";
const TECH1 = "00000000-0000-4000-b000-000000000001";
const TECH2 = "00000000-0000-4000-b000-000000000002";
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
  await expect(page).toHaveURL(/\/my-orders$/);
}

async function seedOrder(
  title: string, technician: string, priority = "medium", description: string | null = null, slot = shiftSlot(),
) {
  const admin = await signIn("admin@flow.local");
  const { data, error } = await admin.rpc("create_work_order", {
    p_client_id: CLIENT,
    p_title: title,
    p_description: description,
    p_priority: priority,
    p_type: "other",
    // RN-09 (#64): franja dentro del turno de mañana (lun–vie 07–15) para poder asignar.
    p_scheduled_start: slot.start,
    p_scheduled_end: slot.end,
    p_technician_id: technician,
  });
  if (error) throw new Error(`crear orden: ${error.message}`);
  return data[0] as { id: string; code: string };
}

test.describe("técnico", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await login(page, "tecnico1@flow.local");
  });

  test("CA-1: en móvil lista solo sus órdenes, por días y urgentes primero en cada día, y el filtro cambia la vista", async ({ page }) => {
    const id = uid();
    // Dos franjas del mismo día (la urgente, más tarde): las urgentes van primero dentro de su grupo.
    let early = shiftSlot();
    let late = shiftSlot();
    if (early.localStart.slice(0, 10) !== late.localStart.slice(0, 10)) [early, late] = [late, shiftSlot()];
    await seedOrder(`E2E Tec baja ${id}`, TECH1, "low", null, early);
    await seedOrder(`E2E Tec urgente ${id}`, TECH1, "urgent", null, late);
    await seedOrder(`E2E Tec ajena ${id}`, TECH2, "urgent");
    await page.reload();

    await expect(page.getByRole("heading", { level: 1, name: "Tareas pendientes" })).toBeVisible();
    await expect(page).toHaveTitle(/Tareas pendientes/);
    // «Activas» en móvil: región con una lista por grupo (F-OT-4, §6.4).
    const list = page.getByRole("region", { name: "Tareas pendientes", exact: true });
    const mine = list.getByRole("listitem").filter({ hasText: id });
    await expect(mine).toHaveCount(2);
    await expect(list.getByRole("list").filter({ hasText: id })).toHaveCount(1);
    await expect(mine.first()).toContainText("urgente");
    await expect(list).not.toContainText(`E2E Tec ajena ${id}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    const filter = page.getByRole("navigation", { name: "Filtrar tareas pendientes" });
    await filter.getByRole("link", { name: "Completadas" }).click();
    await expect(page).toHaveURL(/view=completed/);
    await expect(filter.getByRole("link", { name: "Completadas" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText(id)).toHaveCount(0);

    await filter.getByRole("link", { name: "Todas" }).click();
    await expect(page).toHaveURL(/view=all/);
    await expect(page.getByRole("listitem").filter({ hasText: id })).toHaveCount(2);
  });

  test("CA-2/3/4: detalle con datos del cliente; iniciar con confirmación y completar con notas obligatorias", async ({ page }) => {
    const title = `E2E Tec flujo ${uid()}`;
    const order = await seedOrder(title, TECH1, "high", "Revisar fuga");
    await page.reload();
    await page.getByRole("link", { name: new RegExp(title) }).click();
    await expect(page).toHaveURL(new RegExp(`/my-orders/${order.id}$`));

    const head = page.locator("header", { has: page.getByRole("heading", { level: 1, name: title }) });
    await expect(head).toBeVisible();
    await expect(head).toContainText(order.code);
    const client = page.getByRole("region", { name: "Cliente" });
    await expect(client).toContainText(CLIENT_NAME);
    await expect(client).toContainText("C/ Ejemplo 1, Sevilla");
    await expect(client.getByRole("link", { name: "954000001" })).toBeVisible();
    await expect(page.getByText("Revisar fuga")).toBeVisible();
    await expect(head.getByText("Asignada", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Iniciar orden" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(`¿Iniciar la orden ${order.code}?`);
    await dialog.getByRole("button", { name: "Iniciar", exact: true }).click();
    await expect(head.getByText("En curso", { exact: true })).toBeVisible();

    // Vacío: lo frena el navegador (required); solo espacios: lo rechaza el servidor (RN-02).
    const form = page.getByRole("form", { name: "Completar orden" });
    const notes = form.getByLabel("Notas de resolución");
    await form.getByRole("button", { name: "Completar orden" }).click();
    expect(await notes.evaluate((el) => (el as HTMLTextAreaElement).validity.valueMissing)).toBe(true);
    await notes.fill("   ");
    await form.getByRole("button", { name: "Completar orden" }).click();
    await expect(form.getByRole("alert").first()).toBeVisible();
    await expect(head.getByText("En curso", { exact: true })).toBeVisible();

    await form.getByLabel("Notas de resolución").fill("Junta sustituida");
    await form.getByRole("button", { name: "Completar orden" }).click();
    await expect(head.getByText("Completada", { exact: true })).toBeVisible();
    await expect(page.getByText("Junta sustituida")).toBeVisible();
    await expect(page.getByRole("button", { name: "Iniciar orden" })).toHaveCount(0);
  });

  test("CA-2 RN-05: una orden ajena da 404 y el HTML no contiene sus datos", async ({ page }) => {
    const secret = `E2E Tec secreta ${uid()}`;
    const order = await seedOrder(secret, TECH2, "urgent", `Descripción ${secret}`);

    await page.goto(`/my-orders/${order.id}`);
    await expect(page.getByText(/could not be found|no encontrada|404/i).first()).toBeVisible();
    const html = await page.content();
    const raw = await (await page.request.get(`/my-orders/${order.id}`)).text();
    for (const doc of [html, raw]) {
      expect(doc).not.toContain(secret);
      expect(doc).not.toContain(order.code);
    }
  });
});
