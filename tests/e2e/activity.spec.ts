import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

import { serviceClient, signIn } from "../integration/helpers";
import { bodyBg, BG_RGB, waitForHydration, passMfa } from "./helpers";

/*
 * Issue #35 — /activity (SPEC F-ACT-1). Consultas, filtros y resumen: tests/unit/activity.test.ts y
 * tests/integration/activity.test.ts. Aquí, solo lo que requiere navegador. Datos propios: una persona
 * nueva con 53 registros, para no depender del resto de actividad.
 */

const PASSWORD = "flow-dev-123";
const SHOTS = process.env.ACTIVITY_SHOTS_DIR;
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();

async function login(page: Page, email = "admin@flow.local") {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
  await expect(page).toHaveURL(email.startsWith("admin") ? /\/dashboard$/ : /\/my-orders$/);
}

async function seedActor(name: string) {
  const admin = await signIn("admin@flow.local");
  const { data, error } = await serviceClient().auth.admin.createUser({
    email: `act-e2e-${randomUUID()}@flow.local`,
    password: `Aa1!${randomUUID()}`,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`crear usuario: ${error?.message}`);
  await admin.from("profiles").insert({ id: data.user.id, full_name: name, role: "technician" }).throwOnError();
  const base = Date.UTC(2032, 1, 10, 9);
  const rows = Array.from({ length: 52 }, (_, i) => ({
    actor_id: data.user.id,
    action: "update",
    entity_type: "client",
    entity_id: randomUUID(),
    details: { name: `Cliente e2e ${i}`, email: "oculto@cliente.test" },
    created_at: new Date(base + i * 60_000).toISOString(),
  }));
  rows.push({
    actor_id: data.user.id,
    action: "create",
    entity_type: "profile",
    entity_id: randomUUID(),
    details: { name: "Perfil e2e", email: "oculto@cliente.test" },
    created_at: new Date(base + 60 * 60_000).toISOString(),
  });
  await serviceClient().from("activity_logs").insert(rows).throwOnError();
  return data.user.id;
}

test("F-ACT-1: lista paginada con filtros, accesible y sin datos sensibles", async ({ page }) => {
  const name = `Actividad E2E ${uid()}`;
  const actor = await seedActor(name);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await login(page);
  await page.getByRole("link", { name: "Actividad" }).click();
  await expect(page).toHaveURL(/\/activity$/);
  await expect(page.getByRole("heading", { name: "Actividad", level: 1 })).toBeVisible();

  // Filtro por persona y tipo desde el formulario (etiquetas asociadas).
  await page.getByLabel("Persona").selectOption(actor);
  await page.getByLabel("Tipo de elemento").selectOption("client");
  await expect(page.getByLabel("Desde")).toBeVisible();
  await expect(page.getByLabel("Hasta")).toBeVisible();
  await page.getByRole("button", { name: "Filtrar" }).click();
  await expect(page).toHaveURL(new RegExp(`type=client&actor=${actor}`));
  await waitForHydration(page);
  await expect(page.getByText("52 registros")).toBeVisible();
  // #48: lista compacta de 10 filas por página.
  const body = page.getByRole("list", { name: "Registro de actividad" }).getByRole("listitem");
  await expect(body).toHaveCount(10);
  await expect(body.first()).toContainText("Cliente e2e 51");
  await expect(page.locator("main")).not.toContainText("oculto@cliente.test");
  await expect(page.locator("main")).not.toContainText(actor);

  const axe = await new AxeBuilder({ page }).include("main").analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/actividad-1280-claro.png`, fullPage: true });

  const pager = page.getByRole("navigation", { name: "Paginación del registro" });
  await expect(pager).toContainText("Página 1 de 6");
  await pager.getByRole("link", { name: "Siguiente" }).click();
  await expect(page).toHaveURL(new RegExp(`type=client&actor=${actor}&page=2`));
  await expect(body).toHaveCount(10);
  await expect(body.first()).toContainText("Cliente e2e 41");

  // Issue #37 · criterio 6: fuera de rango → última página válida con el total real.
  await page.goto(`/activity?type=client&actor=${actor}&page=999`);
  await expect(page.getByText("52 registros")).toBeVisible();
  await expect(page.getByText(/^\s*0 registros/)).toHaveCount(0);
  await expect(pager).toContainText("Página 6 de 6");
  await expect(body).toHaveCount(2);
  await expect(body.last()).toContainText("Cliente e2e 0");
  // Sin resultados → página 1.
  await page.goto(`/activity?type=client&actor=${actor}&from=2099-01-01&page=999`);
  await expect(page.getByText("No hay actividad que coincida con los filtros.")).toBeVisible();
  await expect(page.getByText(/^\s*0 registros/)).toBeVisible();
  await expect(pager).toHaveCount(0); // página 1 de 1: sin paginación

  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`/activity?actor=${actor}`);
  await waitForHydration(page);
  expect(await bodyBg(page)).toBe(BG_RGB.dark);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // Issue #37 · criterio 2: el fondo del menú lateral cubre toda la altura de la página (no solo la ventana).
  const side = await page.getByRole("complementary", { name: "Menú lateral" }).evaluate((el) => ({
    h: el.getBoundingClientRect().height,
    doc: document.documentElement.scrollHeight,
    vh: window.innerHeight,
    bg: getComputedStyle(el).backgroundColor,
  }));
  expect(side.doc, "la página es más alta que la ventana").toBeGreaterThan(side.vh);
  expect(side.h).toBeGreaterThanOrEqual(side.doc - 1);
  expect(side.bg).not.toBe("rgba(0, 0, 0, 0)");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/actividad-390-oscuro.png` });
});

test("RN-05: el técnico no entra en /activity", async ({ page }) => {
  await login(page, "tecnico1@flow.local");
  await expect(page.getByRole("link", { name: "Actividad" })).toHaveCount(0);
  await page.goto("/activity");
  await expect(page).toHaveURL(/\/my-orders$/);
  await expect(page.locator("main")).not.toContainText("Registro de actividad");
});
