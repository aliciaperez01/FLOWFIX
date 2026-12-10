import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

import { serviceClient, signIn } from "../integration/helpers";
import {
  addDaysToKey,
  formatDayLong,
  formatWeekRange,
  startOfWeekKey,
  zonedLocalToIso,
  zonedTodayKey,
} from "../../src/lib/work-orders/dates";
import { waitForHydration } from "./helpers";

/*
 * Issue #32 — Planificación (ARCHITECTURE §6.4). Huecos, filas y rangos:
 * tests/unit/planning.test.ts y tests/integration/planning.test.ts. Aquí, solo
 * lo que requiere navegador. Datos propios en fechas lejanas y aleatorias.
 */

const PASSWORD = "flow-dev-123";
const CLIENT = "00000000-0000-4000-c000-000000000001";
const SHOTS = process.env.PLANNING_SHOTS_DIR;
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
const madrid = (local: string) => zonedLocalToIso(local) as string;
/* Lunes aleatorio de invierno (CET) entre 2040 y 2098. */
const farMonday = () => startOfWeekKey(`${2040 + Math.floor(Math.random() * 59)}-0${1 + Math.floor(Math.random() * 2)}-15`);

async function login(page: Page, email = "admin@flow.local") {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(email.startsWith("admin") ? /\/dashboard$/ : /\/my-orders$/);
}

async function insertOrder(fields: Record<string, unknown>) {
  const admin = await signIn("admin@flow.local");
  const { data, error } = await admin
    .from("work_orders")
    .insert({ client_id: CLIENT, created_by: "00000000-0000-4000-a000-000000000001", ...fields })
    .select("id")
    .single();
  if (error) throw new Error(`crear orden: ${error.message}`);
  return data.id as string;
}

async function createTechnician(name: string) {
  const admin = await signIn("admin@flow.local");
  const { data: user, error } = await serviceClient().auth.admin.createUser({
    email: `plan-e2e-${randomUUID()}@flow.local`,
    password: randomUUID(),
    email_confirm: true,
  });
  if (error || !user.user) throw new Error(`crear usuario: ${error?.message}`);
  await admin.from("profiles").insert({ id: user.user.id, full_name: name, role: "technician" }).throwOnError();
  const t = await admin.from("technicians").insert({ profile_id: user.user.id }).select("id").single();
  if (t.error) throw new Error(t.error.message);
  return t.data.id as string;
}

const axeMain = async (page: Page) => {
  const axe = await new AxeBuilder({ page }).include("main").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
};

test("Día: orden en su hora y fila, huecos ≥ 1 h, «Sin asignar» sin huecos, menú y selector activos, navegación y fecha inválida", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  const tag = `E2E Plan ${uid()}`;
  const day = farMonday();
  const tech = await createTechnician(`${tag} Téc`);
  const id = await insertOrder({
    title: tag, technician_id: tech, status: "assigned",
    scheduled_start: madrid(`${day}T10:00`), scheduled_end: madrid(`${day}T12:00`),
  });
  await insertOrder({ title: `${tag} libre`, scheduled_start: madrid(`${day}T14:00`) });
  // Varios días (criterio 7): sin asignar, de las 16:00 hasta las 09:00 del día siguiente.
  const multi = await insertOrder({
    title: `${tag} multi`, scheduled_start: madrid(`${day}T16:00`), scheduled_end: madrid(`${addDaysToKey(day, 1)}T09:00`),
  });
  await login(page);

  await page.goto(`/planning?view=day&date=${day}`);
  await waitForHydration(page);
  await expect(page.getByRole("navigation").getByRole("link", { name: "Planificación" })).toHaveAttribute("aria-current", "page");
  const views = page.getByRole("navigation", { name: "Vista de planificación" });
  await expect(views.getByRole("link", { name: "Día" })).toHaveAttribute("aria-current", "page");
  await expect(views.locator("[aria-current]")).toHaveCount(1);

  const region = page.getByRole("region", { name: `Planificación del ${formatDayLong(day)}` });
  await expect(region).toBeVisible();
  const row = region.getByRole("listitem", { name: `${tag} Téc: 1 orden, 2 huecos libres`, exact: true });
  const card = row.getByRole("link", { name: new RegExp(tag) });
  await expect(card).toContainText("10:00–12:00");
  await expect(card).toHaveAttribute("href", `/work-orders/${id}`);
  await expect(row).toContainText("Libre08:00–10:00");
  await expect(row).toContainText("Libre12:00–18:00");
  const none = region.getByRole("listitem", { name: /^Sin asignar:/ });
  await expect(none.getByRole("link", { name: new RegExp(`${tag} libre`) })).toContainText("14:00");
  await expect(none).not.toContainText("Libre");
  const multiCard = page.locator(`main a[href="/work-orders/${multi}"]`);
  await expect(multiCard).toContainText("16:00–18:00");
  await expect(multiCard).not.toContainText("En proceso");

  await axeMain(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/plan-dia-1280-claro.png`, fullPage: true });

  await page.getByRole("link", { name: "Día siguiente" }).click();
  await expect(page).toHaveURL(new RegExp(`view=day&date=${addDaysToKey(day, 1)}$`));
  // Día final: desde las 8:00 hasta su fin, con «En proceso» visible y en el nombre accesible.
  await expect(multiCard).toContainText("08:00–09:00");
  await expect(multiCard.getByText("En proceso", { exact: true })).toBeVisible();
  await expect(multiCard).toHaveAccessibleName(/^En proceso\. 08:00–09:00/);
  await page.getByRole("link", { name: "Día anterior" }).click();
  await expect(page).toHaveURL(new RegExp(`date=${day}$`));
  await views.getByRole("link", { name: "Técnico" }).click();
  await expect(page).toHaveURL(new RegExp(`view=technician&week=${day}$`));

  await page.goto("/planning?view=day&date=2041-02-30");
  await expect(page.getByRole("region", { name: `Planificación del ${formatDayLong(zonedTodayKey())}` })).toBeVisible();

  // 390 px: la vista Día y su cabecera (título largo del día) no desbordan la página.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/planning?view=day&date=${day}`);
  await waitForHydration(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth), "Día a 390 px no desborda").toBeLessThanOrEqual(390);
  const toolbarRight = await page.locator("#planning-day-title").evaluate((el) => el.closest("article")!.firstElementChild!.getBoundingClientRect().right);
  const cardRight = await page.locator("#planning-day-title").evaluate((el) => el.closest("article")!.getBoundingClientRect().right);
  expect(toolbarRight, "cabecera dentro de la tarjeta").toBeLessThanOrEqual(cardRight);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator(`main a[href="/work-orders/${id}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/work-orders/${id}$`), { timeout: 20_000 });
});

test("Técnico: fila «Inactivo» sin huecos; 390 px con scroll horizontal, primera columna fija y teclado; oscuro y claro", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "dark" });
  const tag = `E2E PlanT ${uid()}`;
  const monday = farMonday();
  const gone = await createTechnician(`${tag} Baja`);
  const goneId = await insertOrder({
    title: tag, technician_id: gone, status: "assigned", scheduled_start: madrid(`${addDaysToKey(monday, 1)}T09:00`),
  });
  // Varios días (criterio 7): técnico activo, lunes 15:00 → miércoles 11:00.
  const busy = await createTechnician(`${tag} Activo`);
  const multi = await insertOrder({
    title: `${tag} multi`, technician_id: busy, status: "assigned",
    scheduled_start: madrid(`${monday}T15:00`), scheduled_end: madrid(`${addDaysToKey(monday, 2)}T11:00`),
  });
  const admin = await signIn("admin@flow.local");
  await admin.rpc("set_technician_active", { p_id: gone, p_active: false }).throwOnError();
  await login(page);

  await page.goto(`/planning?view=technician&week=${addDaysToKey(monday, 3)}`); // jueves → su lunes
  await waitForHydration(page);
  const region = page.getByRole("region", { name: `Planificación por técnico de la ${formatWeekRange(monday).toLowerCase()}` });
  await expect(region).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Vista de planificación" }).getByRole("link", { name: "Técnico" })).toHaveAttribute("aria-current", "page");
  const row = region.getByRole("row").filter({ has: page.getByRole("rowheader", { name: new RegExp(`${tag} Baja`) }) });
  await expect(row.getByRole("rowheader")).toContainText("Inactivo");
  await expect(row.getByRole("link", { name: new RegExp(tag) })).toHaveAttribute("href", `/work-orders/${goneId}`);
  await expect(row.getByRole("link", { name: new RegExp(tag) })).toContainText("09:00");
  await expect(row).not.toContainText("Libre");
  await expect(region.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /^Sin asignar/ }) })).not.toContainText("Libre");
  const busyCells = region
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: new RegExp(`${tag} Activo`) }) })
    .getByRole("cell");
  const card = (n: number) => busyCells.nth(n).locator(`a[href="/work-orders/${multi}"]`);
  await expect(card(0)).toContainText("15:00–18:00");
  await expect(card(0)).not.toContainText("En proceso");
  await expect(busyCells.nth(0)).toContainText("Libre08:00–15:00");
  await expect(card(1)).toContainText("08:00–18:00");
  await expect(card(1)).toHaveAccessibleName(/^En proceso\./);
  await expect(busyCells.nth(1)).not.toContainText("Libre");
  await expect(card(2)).toContainText("08:00–11:00");
  await expect(card(2).getByText("En proceso", { exact: true })).toBeVisible();
  await expect(busyCells.nth(2)).toContainText("Libre11:00–18:00");
  await expect(card(3)).toHaveCount(0);
  await axeMain(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/plan-tecnico-1280-oscuro.png`, fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  await waitForHydration(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/plan-tecnico-390-claro.png`, fullPage: true });
  // «Scroll horizontal propio» (§6.4): la región se desplaza, la página no.
  const dims = await region.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
  expect(dims.sw).toBeGreaterThan(dims.cw);
  expect(await page.evaluate(() => document.documentElement.scrollWidth), "la página no desborda a 390 px").toBeLessThanOrEqual(390);
  const head = row.getByRole("rowheader");
  const x0 = (await head.boundingBox())!.x;
  // Issue #37 · criterio 4: primera columna estrecha y al menos un día entero visible a 390 px.
  const regionBox = (await region.boundingBox())!;
  const headBox = (await head.boundingBox())!;
  expect(headBox.width, "primera columna a 390 px").toBeLessThanOrEqual(100);
  const firstDay = (await region.getByRole("columnheader", { name: new RegExp(formatDayLong(monday)) }).boundingBox())!;
  expect(firstDay.x + firstDay.width, "el lunes cabe entero en la región").toBeLessThanOrEqual(regionBox.x + regionBox.width);
  // Teclado: la región está en el orden de tabulación y se desplaza con las flechas.
  await expect(region).toHaveAttribute("tabindex", "0");
  await region.focus();
  await expect(region).toBeFocused();
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
  await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  // La región se desplaza (> 100 px) y la cabecera de fila apenas se mueve (sticky; tolerancia por el padding del contenedor).
  await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
  expect(Math.abs((await head.boundingBox())!.x - x0)).toBeLessThan(8);
  await axeMain(page);

  // Semana inválida → semana actual.
  await page.goto("/planning?view=technician&week=nope");
  await expect(page.getByRole("heading", { level: 2, name: formatWeekRange(startOfWeekKey(zonedTodayKey())) })).toBeVisible();
});

test("Semana por defecto con selector y tarjeta compacta que abre el detalle en un modal (#41); un técnico no entra en /planning", async ({ page, browser }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  const tag = `E2E PlanS ${uid()}`;
  const monday = farMonday();
  const id = await insertOrder({ title: tag, scheduled_start: madrid(`${addDaysToKey(monday, 2)}T16:30`) });
  const multi = await insertOrder({
    title: `${tag} multi`, scheduled_start: madrid(`${addDaysToKey(monday, 2)}T17:00`), scheduled_end: madrid(`${addDaysToKey(monday, 3)}T10:00`),
  });
  await login(page);

  await page.goto("/planning");
  await waitForHydration(page);
  await expect(page.getByRole("navigation", { name: "Vista de planificación" }).getByRole("link", { name: "Semana" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("region", { name: new RegExp(formatWeekRange(startOfWeekKey(zonedTodayKey())), "i") }).first()).toBeVisible();

  await page.goto(`/planning?view=week&week=${monday}`);
  await waitForHydration(page);
  // #41: tarjeta compacta compartida = botón (no enlace) sin técnico ni «Sin asignar».
  const card = page.locator(`main button[data-order-id="${id}"]:visible`);
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("16:30");
  await expect(card).not.toContainText("Sin asignar");
  await expect(page.locator(`main a[href="/work-orders/${id}"]`)).toHaveCount(0);
  await card.click();
  const dialog = page.getByRole("dialog", { name: tag });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(new RegExp(`/planning\\?view=week&week=${monday}$`));
  await expect(dialog.getByText("Técnico", { exact: true })).toBeVisible(); // el técnico va en el modal
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  // Varios días (criterio 7): miércoles y jueves; «En proceso» solo el jueves.
  const multiCards = page.locator(`main button[data-order-id="${multi}"]:visible`);
  await expect(multiCards).toHaveCount(2);
  await expect(multiCards.nth(0)).toContainText("17:00");
  await expect(multiCards.nth(0)).not.toContainText("En proceso");
  await expect(multiCards.nth(1).getByText("En proceso", { exact: true })).toBeVisible();
  await axeMain(page);

  const ctx = await browser.newContext();
  const tech = await ctx.newPage();
  await login(tech, "tecnico1@flow.local");
  await tech.goto(`/planning?view=week&week=${monday}`);
  await expect(tech).toHaveURL(/\/my-orders$/);
  await expect(tech.getByText(tag)).toHaveCount(0);
  await ctx.close();
});
