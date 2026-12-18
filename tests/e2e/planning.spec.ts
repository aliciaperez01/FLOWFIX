import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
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
import { waitForHydration, passMfa } from "./helpers";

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
  await passMfa(page);
  await expect(page).toHaveURL(email.startsWith("admin") ? /\/dashboard$/ : /\/my-orders$/);
}

async function insertOrder(fields: Record<string, unknown>) {
  const admin = await signIn("admin@flow.local");
  const { data, error } = await admin
    .from("work_orders")
    .insert({ client_id: CLIENT, type: "other", created_by: "00000000-0000-4000-a000-000000000001", ...fields })
    .select("id")
    .single();
  if (error) throw new Error(`crear orden: ${error.message}`);
  return data.id as string;
}

/* Técnico activo con semana tipo (#63/#65); por defecto mañana de lunes a viernes. */
const MORNING_MON_FRI = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, shift: "morning" }));
async function createTechnician(
  name: string,
  { week = MORNING_MON_FRI, phone = null, specialty = null }: { week?: { weekday: number; shift: string }[]; phone?: string | null; specialty?: string | null } = {},
) {
  const admin = await signIn("admin@flow.local");
  const { data: user, error } = await serviceClient().auth.admin.createUser({
    email: `plan-e2e-${randomUUID()}@flow.local`,
    password: `Aa1!${randomUUID()}`,
    email_confirm: true,
  });
  if (error || !user.user) throw new Error(`crear usuario: ${error?.message}`);
  await admin.from("profiles").insert({ id: user.user.id, full_name: name, role: "technician" }).throwOnError();
  const t = await admin.from("technicians").insert({ profile_id: user.user.id, phone, specialty }).select("id").single();
  if (t.error) throw new Error(t.error.message);
  if (week.length) await admin.rpc("set_technician_week", { p_technician_id: t.data.id, p_days: week }).throwOnError();
  return t.data.id as string;
}

const box = async (l: Locator) => (await l.boundingBox())!;

const axeMain = async (page: Page) => {
  const axe = await new AxeBuilder({ page }).include("main").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
};

// #53 · disposición compacta (ARCHITECTURE §6.4). Va primero: con workers=1 corre antes de que
// los demás tests de este archivo creen técnicos activos (cada uno añade una fila).
test("#53 disposición compacta: con el seed, Día y Técnico sin scroll vertical a 1280×900; nombre encima de su línea de tiempo; sin scroll horizontal a 1280 ni a 768 con menú abierto", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);
  const noScroll = async (label: string, width: number, vertical: boolean) => {
    const d = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, h: window.innerHeight }));
    expect(d.sw, `${label}: sin scroll horizontal`).toBeLessThanOrEqual(width);
    if (vertical) expect(d.sh, `${label}: sin scroll vertical`).toBeLessThanOrEqual(d.h);
  };
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    // Día: cada fila es cabecera (nombre/«Sin asignar») y debajo su línea de tiempo, alineadas a la izquierda (sin columna lateral).
    await page.goto("/planning?view=day");
    await waitForHydration(page);
    const dayRegion = page.getByRole("region", { name: /^Planificación del / });
    await expect(dayRegion).toBeVisible();
    await noScroll(`Día 1280 ${scheme}`, 1280, true);
    const items = await dayRegion.getByRole("listitem").filter({ has: page.locator(":scope > :nth-child(2)") }).all();
    expect(items.length, "filas en Día").toBeGreaterThan(1);
    for (const li of items) {
      const [head, line] = [await box(li.locator(":scope > :first-child")), await box(li.locator(":scope > :nth-child(2)"))];
      expect(head.y + head.height, `Día: nombre encima de la línea de tiempo (${await li.getAttribute("aria-label")})`).toBeLessThanOrEqual(line.y + 1);
      expect(Math.abs(line.x - head.x), "Día: línea de tiempo a todo el ancho, sin columna lateral").toBeLessThanOrEqual(4);
    }
    await expect(dayRegion.getByRole("listitem", { name: /^Sin asignar:/ })).toHaveCount(1);
    // Técnico: rowheader encima de las celdas de su fila.
    await page.goto("/planning?view=technician");
    await waitForHydration(page);
    const techRegion = page.getByRole("region", { name: /^Planificación por técnico de la / });
    await expect(techRegion).toBeVisible();
    await noScroll(`Técnico 1280 ${scheme}`, 1280, true);
    const rows = await techRegion.getByRole("row").filter({ has: page.getByRole("rowheader") }).all();
    expect(rows.length, "filas en Técnico").toBeGreaterThan(1);
    for (const r of rows) {
      const [head, cell] = [await box(r.getByRole("rowheader")), await box(r.getByRole("cell").first())];
      expect(head.y + head.height, "Técnico: nombre encima de sus celdas").toBeLessThanOrEqual(cell.y + 1);
      expect(Math.abs(cell.x - head.x), "Técnico: sin columna lateral").toBeLessThanOrEqual(4);
    }
  }
  // 768 con el menú abierto: la página no desborda en ninguna de las dos vistas.
  await page.setViewportSize({ width: 768, height: 900 });
  for (const view of ["day", "technician"]) {
    await page.goto(`/planning?view=${view}`);
    await waitForHydration(page);
    await expect(page.getByRole("complementary", { name: "Menú lateral" }).getByRole("button", { name: "Plegar menú" })).toBeVisible();
    await noScroll(`${view} 768 menú abierto`, 768, false);
  }
});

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
  // #65: huecos dentro del turno (mañana 07–15); otro día con una orden → «Trabajando».
  const row = region.getByRole("listitem", { name: `${tag} Téc: 1 orden, 2 huecos libres, trabajando, turno de mañana`, exact: true });
  const card = row.getByRole("link", { name: new RegExp(tag) });
  await expect(card).toContainText("10:00–12:00");
  await expect(card).toHaveAttribute("href", `/work-orders/${id}`);
  await expect(row).toContainText("Libre07:00–10:00");
  await expect(row).toContainText("Libre12:00–15:00");
  await expect(row).toContainText("Trabajando");
  const none = region.getByRole("listitem", { name: /^Sin asignar:/ });
  await expect(none.getByRole("link", { name: new RegExp(`${tag} libre`) })).toContainText("14:00");
  await expect(none).not.toContainText("Libre");
  const multiCard = page.locator(`main a[href="/work-orders/${multi}"]`);
  await expect(multiCard).toContainText("16:00–22:00"); // eje 7:00–22:00 (#65)
  await expect(multiCard).not.toContainText("En proceso");

  await axeMain(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/plan-dia-1280-claro.png`, fullPage: true });

  await page.getByRole("link", { name: "Día siguiente" }).click();
  await expect(page).toHaveURL(new RegExp(`view=day&date=${addDaysToKey(day, 1)}$`));
  // Día final: desde las 7:00 (inicio del eje) hasta su fin, con «En proceso» visible y en el nombre accesible.
  await expect(multiCard).toContainText("07:00–09:00");
  await expect(multiCard.getByText("En proceso", { exact: true })).toBeVisible();
  await expect(multiCard).toHaveAccessibleName(/^En proceso\. 07:00–09:00/);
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

test("Técnico: fila «Inactivo» sin huecos; 390 px con scroll horizontal, cabecera de fila fija y teclado; oscuro y claro", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "dark" });
  const tag = `E2E PlanT ${uid()}`;
  const monday = farMonday();
  const gone = await createTechnician(`${tag} Baja`);
  const goneId = await insertOrder({
    title: tag, technician_id: gone, status: "assigned", priority: "urgent", scheduled_start: madrid(`${addDaysToKey(monday, 1)}T09:00`),
  });
  // Varios días (criterio 7): técnico activo, lunes 14:00 → miércoles 11:00 (#64: el inicio, dentro de su turno 07–15).
  const busy = await createTechnician(`${tag} Activo`);
  const multi = await insertOrder({
    title: `${tag} multi`, technician_id: busy, status: "assigned",
    scheduled_start: madrid(`${monday}T14:00`), scheduled_end: madrid(`${addDaysToKey(monday, 2)}T11:00`),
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
  // ARCHITECTURE §6.4 (retoque #63/#65): cada celda es un botón con «N órdenes»/«Descanso» y % del turno;
  // el detalle (enlaces a las órdenes y huecos) está en title y en un diálogo al pulsarla.
  const cellButton = (r: Locator, n: number) => r.getByRole("cell").nth(n).getByRole("button");
  const openCell = async (r: Locator, n: number, title: string) => {
    await cellButton(r, n).click();
    const dialog = page.getByRole("dialog", { name: title });
    await expect(dialog).toBeVisible();
    return dialog;
  };
  const closeCell = async (r: Locator, n: number) => {
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(cellButton(r, n)).toBeFocused();
  };
  // Urgente: borde rojo + icono y «incluye urgentes» en el nombre accesible y en el title.
  const goneCell = cellButton(row, 1);
  await expect(goneCell).toContainText("1 orden");
  await expect(goneCell).toHaveAttribute("data-urgent", "true");
  await expect(goneCell.locator("svg")).toHaveCount(1);
  await expect(goneCell).toHaveAccessibleName(new RegExp(`^${tag} Baja, .*: 1 orden, incluye urgentes\\. Ver detalle$`));
  await expect(goneCell).toHaveAttribute("title", /URGENTE/);
  let dialog = await openCell(row, 1, `${tag} Baja`);
  await expect(dialog.getByRole("link", { name: new RegExp(tag) })).toHaveAttribute("href", `/work-orders/${goneId}`);
  await expect(dialog.getByRole("link", { name: new RegExp(tag) })).toContainText("09:00");
  await expect(dialog).not.toContainText("Libre");
  await closeCell(row, 1);
  await expect(row).not.toContainText("Libre");
  await expect(region.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /^Sin asignar/ }) })).not.toContainText("Libre");
  const busyRow = region.getByRole("row").filter({ has: page.getByRole("rowheader", { name: new RegExp(`${tag} Activo`) }) });
  const busyName = `${tag} Activo`;
  const card = (d: Locator) => d.locator(`a[href="/work-orders/${multi}"]`);
  // #65: tramo del día sobre el eje 7:00–22:00; huecos y % dentro del turno de mañana (07–15).
  // Lunes: 1 h de 8 dentro del turno (14:00–15:00) → 12,5 % (redondeo de la vista: 12 o 13).
  await expect(cellButton(busyRow, 0)).toHaveAccessibleName(/Turno de mañana.*1 orden, 1[23] % del turno ocupado/);
  dialog = await openCell(busyRow, 0, busyName);
  await expect(card(dialog)).toContainText("14:00–22:00");
  await expect(card(dialog)).not.toContainText("En proceso");
  await expect(dialog.getByRole("list", { name: "Huecos libres" })).toContainText("Libre07:00–14:00");
  await closeCell(busyRow, 0);
  await expect(cellButton(busyRow, 1)).toHaveAccessibleName(/1 orden, 100 % del turno ocupado/);
  dialog = await openCell(busyRow, 1, busyName);
  await expect(card(dialog)).toContainText("07:00–22:00");
  await expect(card(dialog)).toHaveAccessibleName(/^En proceso\./);
  await expect(dialog).not.toContainText("Libre");
  await closeCell(busyRow, 1);
  await expect(cellButton(busyRow, 2)).toHaveAccessibleName(/1 orden, 50 % del turno ocupado/);
  await expect(cellButton(busyRow, 2)).toHaveAttribute("title", /Libre 11:00–15:00/);
  dialog = await openCell(busyRow, 2, busyName);
  await expect(card(dialog)).toContainText("07:00–11:00");
  await expect(card(dialog).getByText("En proceso", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("list", { name: "Huecos libres" })).toContainText("Libre11:00–15:00");
  await closeCell(busyRow, 2);
  await expect(cellButton(busyRow, 3)).toContainText("0 órdenes");
  await expect(cellButton(busyRow, 5)).toContainText("Descanso"); // sábado sin turno
  await expect(cellButton(busyRow, 5)).toHaveAccessibleName(/: Descanso, 0 órdenes\. Ver detalle$/);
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
  // #53 (disposición compacta, sustituye a la «primera columna estrecha» de #37): la cabecera va encima de sus celdas;
  // al menos un día entero visible a 390 px.
  const regionBox = (await region.boundingBox())!;
  const headBox = (await head.boundingBox())!;
  const firstCell = (await row.getByRole("cell").first().boundingBox())!;
  expect(headBox.y + headBox.height, "la cabecera va encima de sus celdas").toBeLessThanOrEqual(firstCell.y + 1);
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

// #65 · F-PLAN-3: tarjeta de técnico con estado, filtro ?status= (se conserva al cambiar fecha/vista)
// y lista plegada a 6 con «Ver todos (n)» / «Ver menos»; «Sin asignar» fuera del recuento; 390 sin desborde.
test("#65 tarjeta con estado, filtro por estado conservado y lista plegada a 6 técnicos", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  const tag = `E2E PlanE ${uid()}`;
  const day = farMonday();
  const busy = await createTechnician(`${tag} Busy`, { phone: "611222333", specialty: "Gas E2E" });
  await insertOrder({
    title: tag, technician_id: busy, status: "assigned",
    scheduled_start: madrid(`${day}T09:00`), scheduled_end: madrid(`${day}T10:00`),
  });
  await createTechnician(`${tag} Rest`, { week: [] });
  await login(page);

  await page.goto(`/planning?view=day&date=${day}`);
  await waitForHydration(page);
  const region = page.getByRole("region", { name: `Planificación del ${formatDayLong(day)}` });
  const techRows = region.getByRole("listitem", { name: /, (trabajando|disponible|descanso), (turno de|sin turno)/, includeHidden: true });
  const visibleRows = techRows.filter({ visible: true });
  const busyRow = region.getByRole("listitem", { name: new RegExp(`^${tag} Busy:`) });
  await expect(busyRow).toContainText("611222333 · Gas E2E");
  await expect(busyRow).toContainText("Trabajando");
  await expect(busyRow).toHaveAccessibleName(/, trabajando, turno de mañana$/);

  // Plegada: 6 técnicos; «Sin asignar» visible y fuera del recuento.
  const total = await techRows.count();
  expect(total).toBeGreaterThan(6);
  const toggle = page.getByRole("button", { name: `Ver todos (${total})` });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(visibleRows).toHaveCount(6);
  await expect(visibleRows.first()).toHaveAccessibleName(/, trabajando,/); // Trabajando primero
  await expect(region.getByRole("listitem", { name: /^Sin asignar:/ })).toBeVisible();
  // #69: sin Disponibilidad; el botón ya no controla su lista.
  await expect(toggle).toHaveAttribute("aria-controls", /planning-day-rows/);
  await expect(toggle).not.toHaveAttribute("aria-controls", /planning-availability-list/);
  await toggle.click();
  const less = page.getByRole("button", { name: "Ver menos" });
  await expect(less).toHaveAttribute("aria-expanded", "true");
  await expect(visibleRows).toHaveCount(total);
  await less.click();
  await expect(visibleRows).toHaveCount(6);

  // Filtro: solo el estado elegido; «Sin asignar» sigue visible.
  // Desplegable (#120): el botón dice el estado elegido; las opciones son enlaces con aria-current.
  const filter = (state: string) => page.getByRole("button", { name: `Filtrar técnicos por estado: ${state}`, exact: true });
  const option = (state: string) => page.getByRole("menu").getByRole("menuitem", { name: state, exact: true });
  await filter("Todos").click();
  await expect(page.getByRole("menuitem")).toHaveText(["Todos", "Trabajando", "Disponible", "Descanso"]);
  await expect(option("Todos")).toHaveAttribute("aria-current", "page");
  await expect(page.locator('[role="menuitem"][aria-current]')).toHaveCount(1);
  await expect(option("Descanso")).toHaveAttribute("href", /status=rest/);
  await page.waitForTimeout(250); // fin de la animación de entrada: axe mide los colores finales
  expect((await new AxeBuilder({ page }).include('[role="menu"]').analyze()).violations.map((v) => v.id)).toEqual([]);
  // Escape cierra sin cambiar nada y devuelve el foco.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(filter("Todos")).toBeFocused();
  // Con teclado: Intro abre, Fin va a la última opción e Intro la elige.
  await page.keyboard.press("Enter");
  await expect(option("Todos")).toBeFocused();
  await page.keyboard.press("End");
  await expect(option("Descanso")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/[?&]status=rest/);
  await expect(visibleRows.first()).toBeVisible();
  for (const name of await visibleRows.evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")))) {
    expect(name).toMatch(/, descanso, sin turno$/);
  }
  await expect(busyRow).toHaveCount(0);
  await expect(region.getByRole("listitem", { name: /^Sin asignar:/ })).toBeVisible();
  await filter("Descanso").click();
  await option("Trabajando").click();
  await expect(page).toHaveURL(/[?&]status=working/);
  await expect(busyRow).toBeVisible();
  for (const name of await visibleRows.evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")))) {
    expect(name).toMatch(/, trabajando, /);
  }
  // Se conserva al cambiar de fecha y de vista.
  await page.getByRole("link", { name: "Día siguiente" }).click();
  await expect(page).toHaveURL(new RegExp(`date=${addDaysToKey(day, 1)}.*status=working|status=working.*date=${addDaysToKey(day, 1)}`));
  await page.getByRole("navigation", { name: "Vista de planificación" }).getByRole("link", { name: "Técnico" }).click();
  await expect(page).toHaveURL(/view=technician.*status=working/);
  await filter("Trabajando").click();
  await expect(option("Trabajando")).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Escape");
  // Técnico fuera de la semana de hoy: estado del lunes → la fila del técnico con orden el lunes.
  const techHead = page.getByRole("region", { name: /^Planificación por técnico de la / }).getByRole("rowheader", { name: new RegExp(`${tag} Busy`) });
  await expect(techHead).toContainText("611222333 · Gas E2E");
  await expect(techHead).toContainText("Trabajando");
  await axeMain(page);

  // 390: con tarjeta, filtro y botón, la página no desborda.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/planning?view=day&date=${day}`);
  await waitForHydration(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth), "Día a 390 px no desborda").toBeLessThanOrEqual(390);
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

// #42 · F-PLAN-2: tarjeta Carga en las tres vistas, con resumen y tabla accesible; columna lateral
// a 1280, debajo y sin desborde a 390; claro/oscuro; el panel no la muestra.
// #69: el gráfico «Disponibilidad» se quitó: no aparece en ninguna vista.
test("#42/#69 gráficos: Carga con tabla en Día/Semana/Técnico y sin Disponibilidad; lateral a 1280, debajo sin desborde a 390; /dashboard sin ellas", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);
  const aside = page.getByRole("complementary", { name: "Gráficos de la planificación" });
  const cards = () => [aside.getByRole("heading", { name: "Carga de trabajo" })];
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    // Semana actual (seed) y una con el título más largo («septiembre», miércoles).
    for (const view of ["day", "week", "technician", "day&date=2027-09-15", "technician&week=2027-09-13"] as const) {
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/planning?view=${view}`);
        await waitForHydration(page);
        for (const h of cards()) await expect(h, `${view} ${width} ${scheme}`).toBeVisible();
        await expect(page.getByRole("heading", { name: "Disponibilidad" }), `${view}: sin Disponibilidad (#69)`).toHaveCount(0);
        await expect(page.locator("#planning-availability-list")).toHaveCount(0);
        // Resumen textual y tabla accesible por gráfico.
        expect(await aside.getByRole("table").count()).toBeGreaterThanOrEqual(1);
        await expect(aside.getByRole("table", { name: "Órdenes por estado" })).toBeAttached();
        const main = await box(page.getByRole("main").locator("[class*='@container'] > div > div").first());
        const side = await box(aside);
        if (width === 1280) {
          expect(side.x, `${view}: columna lateral a la derecha`).toBeGreaterThanOrEqual(main.x + main.width - 1);
          // Día y Técnico del rango actual: cabecera en una sola línea a 1280.
          if (view === "day" || view === "technician") {
            const title = page.locator(`#planning-${view}-title`);
            const bar = title.locator("xpath=ancestor::div[contains(@class,\"justify-between\")][1]");
            const [left, right, h] = [await box(bar.locator(":scope > :first-child")), await box(bar.locator(":scope > :last-child")), await box(title)];
            expect(h.height, `${view}: título en una línea`).toBeLessThan(30);
            expect(Math.abs(left.y + left.height / 2 - (right.y + right.height / 2)), `${view}: cabecera en una línea`).toBeLessThan(10);
          }
        } else {
          expect(side.y, `${view}: gráficos debajo del calendario`).toBeGreaterThanOrEqual(main.y + main.height - 1);
          const { sw, over } = await page.evaluate(() => {
            const w = document.documentElement.clientWidth;
            const over = [...document.querySelectorAll("main *")].filter((e) => e.getBoundingClientRect().right > w + 1 && !e.closest("[role=region]")).slice(0, 3).map((e) => `${e.tagName}.${e.className.toString().slice(0, 60)}`);
            return { sw: document.documentElement.scrollWidth, over };
          });
          expect(sw, `${view} 390 ${scheme}: sin desborde horizontal (${over.join(" | ")})`).toBeLessThanOrEqual(390);
        }
      }
    }
    await axeMain(page);
  }
  await page.goto("/dashboard");
  await waitForHydration(page);
  await expect(page.getByRole("complementary", { name: "Gráficos de la planificación" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Disponibilidad" })).toHaveCount(0);
});

/* A-04 (Issue #120, WCAG 2.5.8): en móvil, las órdenes de la línea de tiempo miden al menos 24px de alto. */
test("Día a 390 y 1280: los enlaces de orden miden al menos 24 px de alto", async ({ page }) => {
  const tag = `E2E Alto ${uid()}`;
  const day = farMonday();
  const ids = [
    await insertOrder({ title: tag, scheduled_start: madrid(`${day}T10:00`), scheduled_end: madrid(`${day}T12:00`) }),
    await insertOrder({ title: `${tag} solapada`, scheduled_start: madrid(`${day}T11:00`), scheduled_end: madrid(`${day}T13:00`) }),
  ];
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  for (const [w, h] of [[390, 844], [1280, 900]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(`/planning?view=day&date=${day}`);
    await waitForHydration(page);
    for (const id of ids) {
      expect((await box(page.locator(`main a[href="/work-orders/${id}"]`))).height, `${w}px`).toBeGreaterThanOrEqual(24);
    }
  }
});
