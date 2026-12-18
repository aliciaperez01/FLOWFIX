import { expect, test, type Page } from "@playwright/test";

import { shiftSlot, signIn } from "../integration/helpers";
import { appStatus, BG_RGB, listRow, openRow, passMfa, waitForHydration } from "./helpers";

/*
 * Issue #21 — Órdenes de trabajo del admin (F-OT-1..3, RN-05). Usuarios de supabase/seed.sql (solo local).
 * Las órdenes que se modifican se crean aquí (RPC como admin, títulos únicos); las del seed solo se leen.
 * Las reglas (RN-01, RN-03, §4, RN-04, atomicidad) se cubren en tests/integration/work-orders.test.ts.
 */

const PASSWORD = "flow-dev-123";
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
const CLIENT = "00000000-0000-4000-c000-000000000001";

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

async function seedOrder(title: string, priority: "low" | "medium" | "high" | "urgent" = "medium", technician: string | null = null) {
  const slot = shiftSlot();
  const admin = await signIn("admin@flow.local");
  const { data, error } = await admin.rpc("create_work_order", {
    p_client_id: CLIENT,
    p_title: title,
    p_description: null,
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

const row = (page: Page, text: string) => listRow(page, "Órdenes de trabajo", text);
/* #48: el detalle (con fin planificado) y las acciones de estado están en el modal que abre la fila. */
const detail = (page: Page, title: string) => openRow(page, "Órdenes de trabajo", title);

test.describe("admin", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, "admin@flow.local");
  });

  test("CA-1: lista con prioridad en la primera columna, urgentes primero y destacadas (también en oscuro); filtros y búsqueda en la URL", async ({ page }) => {
    const id = uid();
    await seedOrder(`E2E Lista baja ${id}`, "low");
    await seedOrder(`E2E Lista urgente ${id}`, "urgent");

    await page.emulateMedia({ colorScheme: "dark" });
    await page.getByRole("link", { name: "Órdenes de trabajo" }).click();
    await expect(page).toHaveURL(/\/work-orders$/);
    await expect(page.getByRole("link", { name: "Órdenes de trabajo" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("list", { name: "Órdenes de trabajo", exact: true }).getByRole("listitem")).not.toHaveCount(0);

    await page.getByRole("searchbox", { name: "Buscar" }).fill(id);
    await page.getByRole("button", { name: "Filtrar" }).click();
    await expect(page).toHaveURL(new RegExp(`[?&]q=${id}`));
    const rows = row(page, id);
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText(`E2E Lista urgente ${id}`);
    // Prioridad en la primera columna (a la izquierda del título) y con texto.
    const chip = rows.first().getByText("Urgente", { exact: true });
    const chipBox = (await chip.boundingBox())!;
    const titleBox = (await rows.first().getByRole("button", { name: `E2E Lista urgente ${id}` }).boundingBox())!;
    expect(chipBox.x).toBeLessThan(titleBox.x);

    // Urgente destacada con borde rojo (2px, --p-urgent) alrededor de toda la fila, sobre el panel oscuro.
    const look = await rows.first().evaluate((li) => {
      const cs = getComputedStyle(li);
      const probe = document.createElement("div");
      probe.style.color = "var(--p-urgent)";
      document.body.append(probe);
      const urgent = getComputedStyle(probe).color;
      probe.remove();
      return { width: cs.outlineWidth, style: cs.outlineStyle, color: cs.outlineColor, urgent, bg: getComputedStyle(document.body).backgroundColor };
    });
    expect(look).toMatchObject({ width: "2px", style: "solid", color: look.urgent, bg: BG_RGB.dark });
    await page.screenshot({ path: test.info().outputPath("work-orders-dark.png") });

    await page.getByLabel("Prioridad").selectOption("low");
    await page.getByRole("button", { name: "Filtrar" }).click();
    await expect(page).toHaveURL(/[?&]priority=low/);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(`E2E Lista baja ${id}`);
  });

  test.describe("navegador en UTC (como el CI)", () => {
    test.use({ timezoneId: "UTC" });

    test("CA-2: crear una orden con técnico la deja asignada; las horas se interpretan en Europe/Madrid", async ({ page }) => {
      const title = `E2E Alta ${uid()}`;
      await page.goto("/work-orders");
      await page.getByRole("button", { name: "Nueva orden" }).click();
      const dialog = page.getByRole("dialog", { name: "Nueva orden" });
      await dialog.getByLabel("Cliente").selectOption({ label: "Hotel Macarena" });
      await dialog.getByLabel("Título").fill(title);
      // #53 CA-1: «Tipo» es obligatorio en el formulario (required, sin valor por defecto).
      await expect(dialog.getByLabel("Tipo")).toHaveValue("");
      await expect(dialog.getByLabel("Tipo")).toHaveAttribute("required", "");
      await dialog.getByLabel("Tipo").selectOption("electrical");
      await dialog.getByLabel("Prioridad").selectOption("high");
      // #64: el selector de técnico se rellena con la franja (sin fecha no ofrece ninguno).
      await dialog.getByLabel("Inicio planificado").fill("2030-04-01T09:00");
      await dialog.getByLabel("Fin planificado").fill("2030-04-01T11:00");
      await dialog.getByLabel("Técnico").selectOption(await technicianValue(dialog.getByLabel("Técnico"), "Teresa Técnica"));
      await dialog.getByRole("button", { name: "Crear orden" }).click();
      await expect(dialog).toBeHidden();
      await expect(appStatus(page)).toContainText("creada y asignada");
      await page.goto(`/work-orders?q=${encodeURIComponent(title)}`);
      await expect(row(page, title)).toContainText("Asignada");
      await expect(row(page, title)).toContainText("Teresa Técnica");
      // Issue #37 · criterio 1: formato dd/mm/aaaa HH:mm.
      await expect(row(page, title)).toContainText("01/04/2030 09:00");
      const detailDialog = await detail(page, title);
      await expect(detailDialog).toContainText("01/04/2030 11:00");
      // #53 CA-2: el tipo se ve en el modal de la orden.
      await expect(detailDialog).toContainText("Electricidad");
      // Al editar, el campo vuelve con la hora de pared de Madrid, no la del navegador.
      await detailDialog.getByRole("button", { name: /Editar/ }).click();
      const edit = page.getByRole("dialog", { name: /Editar orden/ });
      await expect(edit.getByLabel("Inicio planificado")).toHaveValue("2030-04-01T09:00");
      await expect(edit.getByLabel("Fin planificado")).toHaveValue("2030-04-01T11:00");
      await expect(edit.getByLabel("Tipo")).toHaveValue("electrical");
    });
  });

  test("CA-4: asignar una orden pendiente a un técnico activo", async ({ page }) => {
    const title = `E2E Asigna ${uid()}`;
    await seedOrder(title);
    await page.goto(`/work-orders?q=${encodeURIComponent(title)}`);
    await expect(row(page, title)).toContainText("Pendiente");
    await row(page, title).getByRole("button", { name: /Asignar/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Técnico").selectOption((await technicianValue(dialog.getByLabel("Técnico"), "Tomás Técnico")));
    await dialog.getByRole("button", { name: "Guardar asignación" }).click();
    await expect(dialog).toBeHidden();
    await expect(row(page, title)).toContainText("Asignada");
    await expect(row(page, title)).toContainText("Tomás Técnico");
  });

  test("CA-5: cancelar con confirmación deja la orden cancelada y sin acciones", async ({ page }) => {
    const title = `E2E Cancela ${uid()}`;
    await seedOrder(title, "high");
    await page.goto(`/work-orders?q=${encodeURIComponent(title)}`);
    const dialog = await detail(page, title);
    await dialog.getByRole("button", { name: /Cancelar/ }).click();
    await page.getByRole("dialog", { name: /Cancelar/ }).getByRole("button", { name: "Cancelar orden" }).click();
    // Sin acciones: ni en el modal ni como control hermano en la fila (solo queda el botón que abre el detalle).
    await expect(dialog).toContainText("Cancelada");
    await expect(dialog.getByRole("button", { name: /Editar|Cancelar|Asignar|Reasignar/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(row(page, title)).toContainText("Cancelada");
    await expect(row(page, title).getByRole("button")).toHaveCount(1);
    await page.reload();
    await expect(row(page, title)).toContainText("Cancelada");
  });
});

test("CA-8: un técnico que abre /work-orders es redirigido y el HTML no contiene órdenes ajenas", async ({ page, context }) => {
  const title = `E2E Ajena ${uid()}`;
  await seedOrder(title, "low", "00000000-0000-4000-b000-000000000002");
  await login(page, "tecnico1@flow.local");
  await page.goto("/work-orders");
  await expect(page).toHaveURL(/\/my-orders$/);
  const html = await (await context.request.get("/work-orders", { maxRedirects: 0 })).text();
  for (const leaked of [title, "Revisión de caldera", "Talleres Guadalquivir"]) {
    expect(html, leaked).not.toContain(leaked);
  }
});

/* A-08 (Issue #120, WCAG 1.4.4): con el texto al 200 %, los filtros bajan de línea en vez de solaparse. */
test("filtros con el texto al 200 % a 1280: sin solapes ni desborde", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page, "admin@flow.local");
  await page.goto("/work-orders");
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  const form = page.getByRole("search", { name: "Filtrar órdenes" });
  await expect(form.getByRole("button", { name: "Filtrar" })).toBeVisible();
  const problems = await form.evaluate((el) => {
    const limit = el.getBoundingClientRect().right;
    const fields = [...el.querySelectorAll<HTMLElement>("input, select, label, button")].filter((f) => f.offsetWidth > 1);
    const found: string[] = [];
    fields.forEach((field, i) => {
      const a = field.getBoundingClientRect();
      const name = field.id || field.textContent;
      if (a.right > limit + 1) found.push(`${name} se sale del formulario`);
      for (const other of fields.slice(i + 1)) {
        const b = other.getBoundingClientRect();
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (overlapX > 1 && overlapY > 1) found.push(`${name} solapa con ${other.id || other.textContent}`);
      }
    });
    return found;
  });
  expect(problems).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
});

/* §6.5 (Issue #120): a 390 el diálogo cabe en la pantalla y se llega a su último botón. */
test("«Nueva orden» a 390: cabe en la pantalla y «Crear orden» es alcanzable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, "admin@flow.local");
  await page.goto("/work-orders");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Nueva orden" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva orden" });
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(250); // animación de entrada
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth), "scroll horizontal del diálogo").toBe(0);

  // Con la rueda, como una persona: el último botón queda a la vista y no lo tapa nada.
  await page.mouse.move(195, 422);
  await page.mouse.wheel(0, 5000);
  const submit = dialog.getByRole("button", { name: "Crear orden" });
  await expect(submit).toBeInViewport({ ratio: 1 });
  await submit.click({ trial: true });
});
