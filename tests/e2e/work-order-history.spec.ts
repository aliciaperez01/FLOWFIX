import { expect, test, type Page } from "@playwright/test";
import { passMfa } from "./helpers";

import { shiftSlot, signIn } from "../integration/helpers";

/*
 * Issue #25 — Historial de órdenes (F-OT-6). Usuarios de supabase/seed.sql (solo local).
 * Autoría, technician_changed, RPC 42501/anon y fechas: tests/integration/work-order-history.test.ts
 * y tests/unit/work-order-history.test.tsx. Aquí, solo los flujos que requieren navegador.
 */

const PASSWORD = "flow-dev-123";
const CLIENT = "00000000-0000-4000-c000-000000000001";
const TECH1 = "00000000-0000-4000-b000-000000000001";
const TECH2 = "00000000-0000-4000-b000-000000000002";
const SHOTS = process.env.HISTORY_SHOTS_DIR;
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
  await expect(page).not.toHaveURL(/\/login$/);
}


/* #64: la opción del técnico lleva sus horas («Tomás Técnico · 3 h esa semana»); se elige por nombre. */
async function technicianValue(select: import("@playwright/test").Locator, name: string): Promise<string> {
  const option = select.locator("option", { hasText: name });
  await expect(option).toHaveCount(1);
  return (await option.getAttribute("value"))!;
}

async function seedOrder(title: string, technician: string | null) {
  const slot = shiftSlot();
  const admin = await signIn("admin@flow.local");
  const { data, error } = await admin.rpc("create_work_order", {
    p_client_id: CLIENT,
    p_title: title,
    p_description: null,
    p_priority: "high",
    p_type: "hvac",
    // RN-09 (#64): franja dentro del turno de mañana (lun–vie 07–15) para poder asignar.
    p_scheduled_start: slot.start,
    p_scheduled_end: slot.end,
    p_technician_id: technician,
  });
  if (error) throw new Error(`crear orden: ${error.message}`);
  return data[0] as { id: string; code: string };
}

const orderHeader = (page: Page) => page.locator("header").filter({ has: page.getByRole("heading", { level: 1 }) });
/* #48: la ruta anterior (lista con el modal) queda oculta en el DOM; se cuentan solo las entradas de la página. */
const entries = (page: Page) => page.getByRole("main").locator("[data-history-entry]");

test("CA-1/CA-4: el admin abre la orden desde la tabla; editar, asignar y cancelar actualizan el detalle sin recargar; id inválido → 404", async ({ page }) => {
  // Flujo largo (3 Server Actions); en `next dev` cada ruta/acción se compila la primera vez.
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await login(page, "admin@flow.local");
  const title = `E2E Historial ${uid()}`;
  const order = await seedOrder(title, null);

  await page.goto(`/work-orders?q=${encodeURIComponent(title)}`);
  // #48: la fila abre el modal de detalle, que enlaza la página de la orden.
  await page.getByRole("list", { name: "Órdenes de trabajo", exact: true }).getByRole("button", { name: title, exact: true }).click();
  await page.getByRole("dialog", { name: title }).getByRole("link", { name: "Abrir la página de la orden" }).click();
  // `next dev` compila la ruta en la primera visita; con la batería en paralelo puede pasar de 5 s.
  await expect(page).toHaveURL(new RegExp(`/work-orders/${order.id}$`), { timeout: 20_000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  // #53 CA-2: el tipo se ve en el detalle /work-orders/[id].
  await expect(page.getByRole("main")).toContainText("Climatización");
  await expect(entries(page)).toHaveCount(1);
  await expect(entries(page).first()).toContainText("Ana Admin");

  // Asignar: estado, técnico e historial se actualizan sin recargar.
  await page.getByRole("button", { name: /^Asignar/ }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Técnico").selectOption((await technicianValue(dialog.getByLabel("Técnico"), "Tomás Técnico")));
  await dialog.getByRole("button", { name: "Guardar asignación" }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(entries(page)).toHaveCount(2);
  await expect(entries(page).nth(1)).toContainText("Tomás Técnico");
  await expect(orderHeader(page)).toContainText("Asignada");

  // Editar: los datos cambian sin recargar (no deja línea de historial).
  const edited = `${title} editada`;
  // Nombre exacto: desde #49 también existe «Editar servicios de la orden …».
  await page.getByRole("button", { name: `Editar ${order.code}`, exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Título").fill(edited);
  await dialog.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(edited);

  if (SHOTS) await page.screenshot({ path: `${SHOTS}/detalle-admin-1280-claro.png`, fullPage: true });

  // Cancelar: estado final, sin acciones y nueva línea, sin recargar.
  await page.getByRole("button", { name: /^Cancelar/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar orden" }).click();
  await expect(entries(page)).toHaveCount(3);
  await expect(orderHeader(page)).toContainText("Cancelada");
  await expect(page.getByRole("button", { name: /^(Editar|Asignar|Reasignar|Cancelar)/ })).toHaveCount(0);

  for (const bad of ["no-es-uuid", "00000000-0000-4000-d000-00000000ffff"]) {
    await page.goto(`/work-orders/${bad}`);
    await expect(page.getByText(/could not be found|no encontrada|404/i).first()).toBeVisible();
  }
});

test("CA-2: el técnico ve el historial de su orden con nombres y «Administración» en móvil oscuro; una ajena da 404", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  const mine = await seedOrder(`E2E Hist propia ${uid()}`, TECH2);
  const admin = await signIn("admin@flow.local");
  const { error } = await admin.rpc("assign_work_order", { p_id: mine.id, p_technician_id: TECH1 });
  expect(error).toBeNull();
  const foreign = await seedOrder(`E2E Hist ajena ${uid()}`, TECH2);

  await login(page, "tecnico1@flow.local");
  await page.goto(`/my-orders/${mine.id}`);
  await expect(page.getByRole("heading", { name: "Historial" })).toBeVisible();
  await expect(entries(page)).toHaveCount(2);
  await expect(entries(page).nth(0)).toContainText("Administración");
  await expect(entries(page).nth(0)).toContainText("Teresa Técnica");
  await expect(entries(page).nth(1)).toContainText("Teresa Técnica");
  await expect(entries(page).nth(1)).toContainText("Tomás Técnico");
  await expect(page.locator("main")).not.toContainText("Ana Admin");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/detalle-tecnico-390-oscuro.png`, fullPage: true });

  await page.goto(`/my-orders/${foreign.id}`);
  await expect(page.getByText(/could not be found|no encontrada|404/i).first()).toBeVisible();
  expect(await page.content()).not.toContain(foreign.code);
});
