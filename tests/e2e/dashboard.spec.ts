import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { signIn } from "../integration/helpers";
import {
  addDaysToKey,
  formatDayLong,
  formatWeekRange,
  startOfWeekKey,
  weekdayIndex,
  zonedMidnightToIso,
  zonedTodayKey,
} from "../../src/lib/work-orders/dates";
import { waitForHydration } from "./helpers";

/*
 * Issue #31 — Panel del admin en bento (ARCHITECTURE §6.4); #41 — Semana de 7 días, Mes y modal de detalle. Usuarios de supabase/seed.sql (solo local).
 * Consultas, conteos y orden: tests/integration/dashboard.test.ts; fechas: tests/unit/dashboard-dates.test.ts.
 * Aquí, solo los flujos que requieren navegador.
 */

const PASSWORD = "flow-dev-123";
const CLIENT = "00000000-0000-4000-c000-000000000001";
const SHOTS = process.env.DASHBOARD_SHOTS_DIR;
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@flow.local");
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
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

const randomMonday = () => startOfWeekKey(`${2040 + Math.floor(Math.random() * 59)}-0${1 + Math.floor(Math.random() * 2)}-15`);

async function insertClient(name: string) {
  const admin = await signIn("admin@flow.local");
  const { data, error } = await admin.from("clients").insert({ name }).select("id").single();
  if (error) throw new Error(`crear cliente: ${error.message}`);
  return data.id as string;
}

/* Semana propia: mar con 1 completada, mié con 1 urgente, jue con 7 (+3 más), vie con nombres largos, sáb con 1. */
async function seedWeek(monday: string) {
  const day = (n: number) => addDaysToKey(monday, n);
  const title = `E2E Panel ${uid()}`;
  const id = await insertOrder({ title, priority: "urgent", scheduled_start: `${day(2)}T08:15:00Z`, scheduled_end: `${day(2)}T10:00:00Z`, description: "Descripción E2E del modal" }); // mié 09:15 Madrid
  for (let h = 8; h < 15; h++) await insertOrder({ title: `${title} jue ${h}`, scheduled_start: `${day(3)}T${String(h).padStart(2, "0")}:00:00Z` });
  const longClient = await insertClient(`Cliente con un nombre larguísimo ${uid()} Sociedad Limitada de Servicios Técnicos`);
  const longTitle = `${title} título muy largo que no cabe en la tarjeta compacta de la semana ni en dos líneas de texto porque sigue y sigue`;
  const longId = await insertOrder({ title: longTitle, client_id: longClient, scheduled_start: `${day(4)}T09:00:00Z`, scheduled_end: `${day(4)}T17:45:00Z` });
  const satTitle = `${title} sábado`;
  await insertOrder({ title: satTitle, scheduled_start: `${day(5)}T09:00:00Z` });
  return { day, title, id, longTitle, longId, satTitle };
}

async function completeOrder(title: string, start: string) {
  const id = await insertOrder({ title, status: "assigned", technician_id: "00000000-0000-4000-b000-000000000001", scheduled_start: start });
  const tech = await signIn("tecnico1@flow.local");
  for (const status of ["in_progress", "completed"]) {
    const { error } = await tech.from("work_orders").update({ status, ...(status === "completed" ? { resolution_notes: "Notas E2E de resolución" } : {}) }).eq("id", id);
    if (error) throw new Error(`${status}: ${error.message}`);
  }
  return id;
}

const box = async (l: Locator) => (await l.boundingBox())!;

test("1280 claro/oscuro: Indicadores → Pendientes → Calendario; Semana lun–vie sin scroll, aviso de fin de semana, «+N más», tarjeta y leyenda (#41)", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  const monday = randomMonday();
  const { day, title, id, longTitle, satTitle } = await seedWeek(monday);
  await completeOrder(`${title} martes hecha`, `${day(1)}T09:00:00Z`);
  await login(page);

  await page.goto(`/dashboard?week=${day(3)}`); // jueves → se normaliza al lunes
  await waitForHydration(page);
  const board = page.getByRole("region", { name: new RegExp(formatWeekRange(monday), "i") }).first();
  await expect(board).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/panel-1280-claro.png`, fullPage: true });

  // Orden visual y de DOM; el calendario es el bloque de mayor superficie.
  const sel = (i: string) => page.locator(`main [aria-labelledby="${i}"]`);
  const [ind, done, chart, pend, cal] = await Promise.all(["in-progress-label", "scheduled-week-label", "completion-chart-title", "pending-queue-label", "week-board-title"].map((i) => box(sel(i))));
  expect(Math.abs(done.y - ind.y), "indicadores en fila").toBeLessThan(4);
  expect(chart.y, "gráfico bajo «Completadas»").toBeGreaterThanOrEqual(done.y + done.height - 1);
  expect(Math.abs(chart.x - done.x)).toBeLessThan(2);
  expect(Math.max(ind.y + ind.height, chart.y + chart.height)).toBeLessThanOrEqual(pend.y + 1);
  expect(pend.y + pend.height).toBeLessThanOrEqual(cal.y + 1);
  for (const b of [ind, done, chart, pend]) expect(cal.width * cal.height).toBeGreaterThan(b.width * b.height);
  const domOrder = await page.evaluate(() => {
    const els = ["in-progress-label", "scheduled-week-label", "pending-queue-label", "week-board-title"].map((i) => document.querySelector(`main [aria-labelledby="${i}"]`)!);
    return els.every((el, i) => i === 0 || (els[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
  });
  expect(domOrder, "DOM en el mismo orden").toBe(true);

  // B1: solo lunes a viernes, en orden, sin scroll horizontal.
  const columns = board.locator(":scope > ol > li");
  await expect(columns).toHaveCount(5);
  for (let n = 0; n < 5; n++) await expect(columns.nth(n)).toHaveAccessibleName(new RegExp(`^${formatDayLong(day(n))}`));
  await expect(columns.nth(0).getByText("Sin órdenes")).toBeVisible();
  expect(await board.evaluate((el) => el.scrollWidth - el.clientWidth), "sin scroll en la región").toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
  const colBoxes = await Promise.all([0, 1, 2, 3, 4].map((n) => box(columns.nth(n))));
  for (let n = 1; n < 5; n++) expect(colBoxes[n].x, "cronológico").toBeGreaterThan(colBoxes[n - 1].x);
  expect(Math.max(...colBoxes.map((b) => b.width)) - Math.min(...colBoxes.map((b) => b.width)), "anchos iguales").toBeLessThan(2);
  await expect(board.locator("button[data-order-id]").filter({ hasText: satTitle })).toHaveCount(0);

  // B1: aviso de fin de semana → modal con el sábado.
  const card = page.locator('main [aria-labelledby="week-board-title"]');
  await card.getByRole("button", { name: "1 en fin de semana" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByRole("button", { name: new RegExp(satTitle) })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();

  // B2: máx. 4 por día y «+3 más» → modal del día; ninguna columna con scroll interno.
  const thu = columns.nth(3);
  await expect(thu.locator("button[data-order-id]")).toHaveCount(4);
  await thu.getByRole("button", { name: /^\+3 más/ }).click();
  await expect(dlg.locator("button[data-order-id]")).toHaveCount(7);
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
  const scrollers = await board.evaluate((el) =>
    [...el.querySelectorAll("ol > li, ol > li *")].filter((e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)).length,
  );
  expect(scrollers, "sin scroll interno en columnas").toBe(0);

  // B3: tarjeta = botón; hora en su línea sin recortar; título ≤ 2 líneas; cliente 1; franja y borde rojo en urgentes.
  const urgentCard = board.locator(`button[data-order-id="${id}"]`);
  await expect(urgentCard).toHaveAttribute("data-urgent", "true");
  await expect(urgentCard).toContainText("09:15");
  await expect(urgentCard).toContainText(title);
  await expect(urgentCard).not.toContainText("Sin asignar");
  const urgentStyle = await urgentCard.evaluate((el) => { const s = getComputedStyle(el); return { left: s.borderLeftWidth, outline: s.outlineStyle, outlineW: s.outlineWidth }; });
  expect(urgentStyle).toEqual({ left: "4px", outline: "solid", outlineW: "2px" });
  await expect(board.locator('a[href^="/work-orders/"]')).toHaveCount(0);
  const longCard = board.locator("button[data-order-id]").filter({ hasText: longTitle });
  const parts = await longCard.evaluate((el) => {
    const spans = [...el.querySelectorAll(":scope > span")] as HTMLElement[];
    const [timeRow, titleEl, clientEl] = spans;
    const time = timeRow.querySelector(".whitespace-nowrap, span span:last-child") as HTMLElement;
    const lines = (e: HTMLElement) => e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight);
    return {
      timeText: timeRow.textContent,
      timeClipped: time.scrollWidth > time.clientWidth || timeRow.getBoundingClientRect().right > el.getBoundingClientRect().right,
      timeAbove: timeRow.getBoundingClientRect().bottom <= titleEl.getBoundingClientRect().top + 1,
      titleLines: lines(titleEl),
      titleClamped: titleEl.scrollHeight > titleEl.clientHeight,
      clientLines: lines(clientEl),
      clientClipped: clientEl.scrollWidth > clientEl.clientWidth,
      leftBorder: getComputedStyle(el).borderLeftWidth,
    };
  });
  expect(parts.timeText).toContain("10:00");
  expect(parts.timeText).toContain("18:45");
  expect(parts.timeClipped, "hora sin recortar").toBe(false);
  expect(parts.timeAbove, "hora en su propia línea").toBe(true);
  expect(parts.titleLines, "título máx. 2 líneas").toBeLessThan(2.5);
  expect(parts.titleClamped, "título largo recortado a 2 líneas").toBe(true);
  expect(parts.clientLines, "cliente 1 línea").toBeLessThan(1.5);
  expect(parts.clientClipped).toBe(true);
  expect(parts.leftBorder, "franja de prioridad").toBe("4px");
  const fri = colBoxes[4];
  const lc = await box(longCard);
  expect(lc.x + lc.width).toBeLessThanOrEqual(fri.x + fri.width + 1);

  // B4: estado como punto con nombre accesible + leyenda.
  await expect(urgentCard.locator('[data-status="pending"] .sr-only')).toHaveText("Pendiente");
  await expect(urgentCard.locator("svg")).toHaveCount(0);
  await expect(card.getByRole("list", { name: "Leyenda de estados" }).getByRole("listitem")).toHaveCount(4);

  // B5: «x/y hechas» y recuento sin truncar.
  const tue = columns.nth(1);
  await expect(tue.getByText("1/1 hechas")).toBeVisible();
  await expect(thu.getByText("0/7 hechas")).toBeVisible();
  const countEl = thu.getByText("7 órdenes", { exact: true });
  expect(await countEl.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);

  // Semana sin órdenes de fin de semana: sin aviso. Semana en la URL.
  await page.getByRole("link", { name: "Semana siguiente" }).click();
  await expect(page).toHaveURL(new RegExp(`week=${day(7)}$`));
  await expect(page.getByRole("region", { name: new RegExp(formatWeekRange(day(7)), "i") }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /en fin de semana/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Semana anterior" }).click();
  await expect(page).toHaveURL(new RegExp(`week=${monday}$`));
  await expect(board).toBeVisible();

  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(400); // transición de color del tema
    if (SHOTS && scheme === "dark") await page.screenshot({ path: `${SHOTS}/panel-1280-oscuro.png`, fullPage: true });
    const axe = await new AxeBuilder({ page }).include("main").analyze();
    expect(axe.violations.map((v) => `${scheme} ${v.id}: ${v.nodes.length}`)).toEqual([]);
  }
});

test("Hoy mide lo mismo que el resto; «En curso ahora» abre el modal y «Ver N más» despliega (F1); «Programadas · semana» es siempre la actual (F2)", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  const title = `E2E Curso ${uid()}`;
  const id = await insertOrder({ title, status: "assigned", technician_id: "00000000-0000-4000-b000-000000000001", scheduled_start: "1990-01-01T08:00:00Z" });
  const tech = await signIn("tecnico1@flow.local");
  const { error } = await tech.from("work_orders").update({ status: "in_progress" }).eq("id", id);
  if (error) throw new Error(error.message);
  // F1: más de 6 en curso (el seed trae 5): 6 propias más, también antiguas.
  const extra: string[] = [];
  for (let d = 2; d <= 7; d++) {
    const x = await insertOrder({ title: `${title} extra ${d}`, status: "assigned", technician_id: "00000000-0000-4000-b000-000000000001", scheduled_start: `1990-01-0${d}T08:00:00Z` });
    const r = await tech.from("work_orders").update({ status: "in_progress" }).eq("id", x);
    if (r.error) throw new Error(r.error.message);
    extra.push(x);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await login(page);
  await waitForHydration(page);

  // Columna de hoy (si cae en laborable): mismo relleno y ancho que las demás.
  const today = zonedTodayKey();
  if (weekdayIndex(today) < 5) {
    const cols = page.getByRole("region", { name: new RegExp(formatWeekRange(startOfWeekKey(today)), "i") }).first().locator(":scope > ol > li");
    const metrics = await cols.evaluateAll((els) => els.map((e) => { const s = getComputedStyle(e); return { today: e.hasAttribute("data-today"), pad: s.padding, w: Math.round(e.getBoundingClientRect().width) }; }));
    const t = metrics.find((m) => m.today)!;
    for (const m of metrics) expect({ pad: m.pad, w: m.w }).toEqual({ pad: t.pad, w: t.w });
  }

  // C: fila con hora, tarea, cliente y técnico (la más antigua va primero); abre el modal.
  const row = page.getByRole("list", { name: "Órdenes en curso" }).locator(`button[data-order-id="${id}"]`);
  await expect(row).toContainText(title);
  await expect(row).toContainText(/\d{2}:\d{2}/);
  await expect(row).not.toContainText("Sin técnico");
  await row.click();
  const dialog = page.getByRole("dialog", { name: title });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByText("En curso", { exact: true }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();

  // F1: 6 visibles; «Ver N más» (aria-expanded/controls) despliega el resto en la misma rejilla, sin animación con reduced-motion.
  const list = page.getByRole("list", { name: "Órdenes en curso" });
  const tiles = list.locator(":scope > li");
  await expect(tiles).toHaveCount(6);
  const toggle = page.locator('main [aria-labelledby="in-progress-label"] button[aria-expanded]');
  await expect(toggle).toHaveText(/^Ver \d+ más$/);
  const hiddenCount = Number((await toggle.innerText()).match(/\d+/)![0]);
  expect(hiddenCount).toBeGreaterThanOrEqual(1);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toHaveAttribute("aria-controls", (await list.getAttribute("id"))!);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(toggle).toHaveText("Ver menos");
  await expect(tiles).toHaveCount(6 + hiddenCount);
  expect(await tiles.last().evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
  await toggle.click();
  await expect(tiles).toHaveCount(6);
  await expect(page.locator('main [aria-labelledby="in-progress-label"]').getByRole("link")).toHaveCount(0);

  // F2: «Programadas · semana» muestra la semana actual aunque el calendario esté en otra.
  const sched = page.locator('main [aria-labelledby="scheduled-week-label"]');
  await expect(sched.locator("#scheduled-week-label")).toHaveText("Programadas · semana");
  const current = await sched.getByRole("img").getAttribute("aria-label");
  await page.goto(`/dashboard?week=${randomMonday()}`);
  await expect(sched.getByRole("img")).toHaveAttribute("aria-label", current!);
  await page.goto("/dashboard?view=month&month=2045-02");
  await expect(sched.getByRole("img")).toHaveAttribute("aria-label", current!);

  // Se cancelan al final para no quedar en «En curso ahora» de otras ejecuciones.
  const admin = await signIn("admin@flow.local");
  for (const x of [id, ...extra]) await admin.rpc("cancel_work_order", { p_id: x });
});

test("Modal de detalle (1280): campos, acciones según estado, foco atrapado, Escape/botón/fuera y sin navegar (#41)", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  const monday = randomMonday();
  const { day, title, id } = await seedWeek(monday);
  // Completada (técnico real): notas de resolución, historial y sin acciones.
  const doneTitle = `${title} completada`;
  const doneId = await insertOrder({ title: doneTitle, status: "assigned", technician_id: "00000000-0000-4000-b000-000000000001", scheduled_start: `${day(1)}T09:00:00Z` });
  const tech = await signIn("tecnico1@flow.local");
  for (const status of ["in_progress", "completed"]) {
    const { error } = await tech.from("work_orders").update({ status, ...(status === "completed" ? { resolution_notes: "Notas E2E de resolución" } : {}) }).eq("id", doneId);
    if (error) throw new Error(`${status}: ${error.message}`);
  }
  await login(page);
  const url = `/dashboard?week=${monday}`;
  await page.goto(url);
  await waitForHydration(page);

  const card = page.locator(`main [aria-labelledby="week-board-title"] button[data-order-id="${id}"]:visible`);
  await card.click();
  const dialog = page.getByRole("dialog", { name: title });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(new RegExp(`${url.replace("?", "\\?")}$`));
  for (const text of ["Cliente", "Trabajo", "Técnico", "Inicio planificado", "Fin planificado", "Historial", "Descripción E2E del modal", "Pendiente", "Urgente"]) {
    await expect(dialog.getByText(text, { exact: true }).first(), text).toBeVisible();
  }
  await expect(dialog.getByText(/^OT-/).first()).toBeVisible();
  for (const name of [/^Editar/, /^Asignar/, /^Cancelar/]) await expect(dialog.getByRole("button", { name })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Abrir la página de la orden" })).toHaveAttribute("href", `/work-orders/${id}`);
  await expect(dialog.getByRole("button", { name: "Cerrar" })).toBeVisible();
  // Foco atrapado.
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((el) => el.contains(document.activeElement)), `Tab ${i}`).toBe(true);
  }
  // Escape: cierra y devuelve el foco a la tarjeta.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(card).toBeFocused();

  // Asignar desde el modal (mismos diálogos): el detalle se recarga sin salir del panel.
  await card.click();
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole("button", { name: /^Asignar/ }).click();
  const assign = page.getByRole("dialog", { name: /^Asignar orden/ });
  await assign.getByLabel("Técnico").selectOption({ label: "Tomás Técnico" });
  await assign.getByRole("button", { name: "Guardar asignación" }).click();
  await expect(assign).toBeHidden({ timeout: 15_000 });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Asignada", { exact: true }).first()).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByText("Tomás Técnico").first()).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Reasignar/ })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${url.replace("?", "\\?")}$`));
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(dialog).toBeHidden();

  // Tras una acción y el cierre, el panel queda usable: sin bloqueo de scroll y otra tarjeta abre su modal.
  await expect(page.locator("body"), "sin scroll bloqueado tras cerrar").not.toHaveAttribute("data-scroll-locked", /.*/, { timeout: 5_000 });
  // Completada: notas e historial; sin acciones. Cierre pulsando fuera.
  await page.locator(`main [aria-labelledby="week-board-title"] button[data-order-id="${doneId}"]:visible`).click();
  const done = page.getByRole("dialog", { name: doneTitle });
  await expect(done.getByText("Notas E2E de resolución")).toBeVisible({ timeout: 15_000 });
  await expect(done.getByText("Notas de resolución")).toBeVisible();
  await expect(done.getByText("Completada", { exact: true }).first()).toBeVisible();
  await expect(done.getByRole("button", { name: /^(Editar|Asignar|Reasignar|Cancelar)/ })).toHaveCount(0);
  await page.mouse.click(5, 5);
  await expect(done).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${url.replace("?", "\\?")}$`));
});

test("Mes (1280): estado en la URL, lista reducida por día y modal del día o de la tarea (#41)", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  const monday = randomMonday();
  const { day, title, id } = await seedWeek(monday);
  await login(page);
  await page.goto(`/dashboard?week=${monday}`);
  await waitForHydration(page);

  const month = monday.slice(0, 7);
  await page.getByRole("navigation", { name: "Vista del calendario" }).getByRole("link", { name: "Mes" }).click();
  await expect(page).toHaveURL(new RegExp(`/dashboard\\?view=month&month=${month}$`));
  const grid = page.getByRole("region", { name: /^Órdenes de / });
  const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const workdays = Array.from({ length: lastDay }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`).filter((d) => weekdayIndex(d) < 5);
  await expect(grid.locator(":scope > ol > li"), "Mes: solo lunes a viernes").toHaveCount(workdays.length);
  await expect(grid.locator(":scope > ol > li").first()).toHaveAccessibleName(new RegExp(`^${formatDayLong(workdays[0])}`));
  await expect(page.getByRole("button", { name: /en fin de semana/ })).toBeVisible(); // el sábado sembrado
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);

  // Jueves con 7: 3 visibles y «+4 más» → modal del día; desde él, una tarea con «Volver».
  const thu = grid.getByRole("listitem", { name: new RegExp(`^${formatDayLong(day(3))}`) });
  await expect(thu.locator("button[data-order-id]")).toHaveCount(3);
  await thu.getByRole("button", { name: /^\+4 más/ }).click();
  const dayDialog = page.getByRole("dialog");
  await expect(dayDialog.getByText("Planificación del día")).toBeVisible();
  await expect(dayDialog.locator("button[data-order-id]")).toHaveCount(7);
  await dayDialog.locator("button[data-order-id]").first().click();
  await expect(dayDialog.getByRole("button", { name: /^Volver a/ })).toBeVisible({ timeout: 15_000 });
  await expect(dayDialog.getByRole("heading", { name: new RegExp(`${title} jue`) })).toBeVisible({ timeout: 15_000 });
  await dayDialog.getByRole("button", { name: /^Volver a/ }).click();
  await expect(dayDialog.getByText("Planificación del día")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dayDialog).toBeHidden();

  // Tarea del miércoles → su detalle.
  await grid.locator(`button[data-order-id="${id}"]`).click();
  await expect(page.getByRole("dialog", { name: title })).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(new RegExp(`month=${month}$`));

  // Navegación por meses y vuelta a Semana.
  await page.getByRole("link", { name: "Mes siguiente" }).click();
  const next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1)).toISOString().slice(0, 7);
  await expect(page).toHaveURL(new RegExp(`view=month&month=${next}$`));
  await page.getByRole("navigation", { name: "Vista del calendario" }).getByRole("link", { name: "Semana" }).click();
  await expect(page).toHaveURL(/\/dashboard\?week=\d{4}-\d{2}-\d{2}$/);
});

test("390 oscuro: mismo orden que en escritorio, sin desbordar, y el modal cabe (#41)", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  const monday = randomMonday();
  const { id, title } = await seedWeek(monday);
  await login(page);
  await page.goto(`/dashboard?week=${monday}`);
  await waitForHydration(page);

  const ids = ["in-progress-label", "scheduled-week-label", "pending-queue-label", "week-board-title"];
  const present = (await Promise.all(ids.map(async (i) => ((await page.locator(`main [aria-labelledby="${i}"]`).count()) ? i : null)))).filter(Boolean) as string[];
  expect(present).toContain("pending-queue-label");
  const ys = await Promise.all(present.map(async (i) => (await box(page.locator(`main [aria-labelledby="${i}"]`))).y));
  expect(ys, "vertical: indicadores → pendientes → calendario").toEqual([...ys].sort((a, b) => a - b));
  expect(present.indexOf("week-board-title")).toBe(present.length - 1);
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), "sin desbordar a 390 px (semana/mes que no es el actual)").toBeLessThanOrEqual(390);

  await page.locator(`main [aria-labelledby="week-board-title"] button[data-order-id="${id}"]:visible`).click();
  const dialog = page.getByRole("dialog", { name: title });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(300); // animación de entrada
  const d = await box(dialog);
  expect(d.x).toBeGreaterThanOrEqual(0);
  expect(d.x + d.width).toBeLessThanOrEqual(390);
  expect(d.y).toBeGreaterThanOrEqual(0);
  expect(d.y + d.height).toBeLessThanOrEqual(844);
  await expect(dialog.getByRole("button", { name: "Cerrar" })).toBeInViewport();
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await expect(dialog).toBeHidden();

  // Mes a 390: sin desbordar.
  await page.goto(`/dashboard?view=month&month=${monday.slice(0, 7)}`);
  await expect(page.getByRole("region", { name: /^Órdenes de / })).toBeVisible();
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), "sin desbordar a 390 px (semana/mes que no es el actual)").toBeLessThanOrEqual(390);
});

test("Gráfico (E3): selector Día/Semana/Mes en ?chart= conserva view/month, valores con ratón y teclado, sin desbordar a 1280 y 390", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);
  await page.goto("/dashboard?view=month&month=2045-02");
  await waitForHydration(page);
  const nav = page.getByRole("navigation", { name: "Periodo del gráfico" });
  await expect(nav.getByRole("link", { name: "Día" })).toHaveAttribute("aria-current", "page");
  const figure = page.getByRole("figure", { name: /Programadas y completadas|esta semana/i });
  await expect(figure.getByRole("img")).toHaveCount(5); // lun–vie
  for (const [label, range, count] of [["Semana", "week", 8], ["Mes", "month", 6]] as const) {
    await nav.getByRole("link", { name: label }).click();
    await expect(page).toHaveURL(new RegExp(`/dashboard\\?view=month&month=2045-02&chart=${range}$`));
    await expect(nav.getByRole("link", { name: label })).toHaveAttribute("aria-current", "page");
    await expect(figure.getByRole("img")).toHaveCount(count);
    await expect(page.getByRole("heading", { level: 2, name: "Febrero de 2045" })).toBeVisible(); // el calendario se conserva
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
  }
  // Valores: ratón y teclado.
  const periods = figure.getByRole("img");
  await periods.first().hover();
  await expect(figure.getByText(/^\d+ programadas$/)).toBeVisible();
  await page.mouse.move(5, 890);
  await periods.last().focus();
  await expect(figure.getByText(/^\d+ completadas$/)).toBeVisible();
  await expect(periods.last()).toHaveAccessibleName(/: \d+ programadas, \d+ completadas$/);
  await expect(figure.getByRole("table")).toHaveCount(1);
  const axe = await new AxeBuilder({ page }).include("main").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);

  // Vuelta a Día: sin ?chart=; conserva view y month.
  await nav.getByRole("link", { name: "Día" }).click();
  await expect(page).toHaveURL(/\/dashboard\?view=month&month=2045-02$/);

  await page.setViewportSize({ width: 390, height: 844 });
  for (const range of ["day", "week", "month"]) {
    await page.goto(`/dashboard?chart=${range}`);
    await expect(figure).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `390 ${range}`).toBeLessThanOrEqual(390);
    const f = (await figure.boundingBox())!;
    expect(f.x + f.width).toBeLessThanOrEqual(390);
  }
});

test("Pendientes (1280): ratón o foco destacan la fila y muestran la descripción; reduced-motion sin transición (#41)", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  const title = `E2E Hover ${uid()}`;
  const id = await insertOrder({ title, priority: "urgent", scheduled_start: "1995-01-01T09:00:00Z", description: "Descripción breve E2E" });
  await login(page);
  await waitForHydration(page);

  const row = page.getByRole("list", { name: "Siguientes órdenes pendientes" }).getByRole("listitem").filter({ hasText: title });
  const descBox = row.locator("div.col-span-3").filter({ hasText: "Descripción breve E2E" });
  const shown = () => descBox.evaluate((el) => Number(getComputedStyle(el).opacity) > 0.9 && el.getBoundingClientRect().height > 8);
  const desc = { toBe: (v: boolean) => expect.poll(shown, { timeout: 5_000 }).toBe(v) };
  await page.mouse.move(5, 890); // el puntero queda donde estaba «Iniciar sesión», que puede caer sobre la fila
  const look = () => row.evaluate((el) => { const s = getComputedStyle(el); return { t: `${s.translate}|${s.transform}`, sh: s.boxShadow }; });
  await desc.toBe(false);
  const rest = await look();

  await row.hover();
  await desc.toBe(true);
  await expect.poll(async () => JSON.stringify(await look())).not.toBe(JSON.stringify(rest));
  await page.mouse.move(5, 890);
  await desc.toBe(false);

  // Teclado: el foco en el enlace o en «Asignar» destaca la fila entera.
  await row.locator("button[data-order-id]").focus();
  await desc.toBe(true);
  await expect.poll(async () => JSON.stringify(await look())).not.toBe(JSON.stringify(rest));
  await row.getByRole("button", { name: /^Asignar/ }).focus();
  await desc.toBe(true);
  await page.locator("body").evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await desc.toBe(false);

  // E2: pulsar en cualquier punto de la fila (la fecha) abre el modal sin navegar; sin controles anidados.
  await expect(row.locator('a[href^="/work-orders/"]')).toHaveCount(0);
  const nested = await row.evaluate((li) => [...li.querySelectorAll("a, button, input, select, [tabindex]")].filter((el) => el.parentElement?.closest("a, button") !== null).length);
  expect(nested, "sin controles interactivos anidados").toBe(0);
  // Clic real en la posición de la fecha (la superposición de la fila recibe el clic).
  const dateBox = (await row.locator("p").filter({ hasText: /\d{2}\/\d{2}\/\d{4}/ }).boundingBox())!;
  await page.mouse.click(dateBox.x + dateBox.width / 2, dateBox.y + dateBox.height / 2);
  const detail = page.getByRole("dialog", { name: title });
  await expect(detail).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.keyboard.press("Escape");
  await expect(detail).toBeHidden();
  await expect(page.locator("body")).not.toHaveAttribute("data-scroll-locked", /.*/, { timeout: 5_000 });
  // «Asignar» abre su propio diálogo, no el modal de detalle.
  await row.getByRole("button", { name: /^Asignar/ }).click();
  await expect(page.getByRole("dialog", { name: /^Asignar orden/ })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.mouse.move(5, 890);

  // Reduced-motion: sin transición, mismo comportamiento.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const durations = await row.evaluate((el) => [el, el.querySelector("div.col-span-3") as HTMLElement].map((e) => getComputedStyle(e).transitionDuration));
  expect(durations.every((d) => /^0s(, 0s)*$/.test(d)), JSON.stringify(durations)).toBe(true);
  await row.hover();
  await desc.toBe(true);

  const admin = await signIn("admin@flow.local");
  await admin.rpc("cancel_work_order", { p_id: id });
});

test("Pendientes: «Asignar» desde el panel saca la orden de la cola sin recargar (390 oscuro)", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  // Urgente y muy antigua: encabeza la cola de pendientes.
  const title = `E2E Cola ${uid()}`;
  await insertOrder({ title, priority: "urgent", scheduled_start: "1995-01-02T09:00:00Z" });
  await login(page);
  await waitForHydration(page);

  const queue = page.getByRole("list", { name: "Siguientes órdenes pendientes" });
  const item = queue.getByRole("listitem").filter({ hasText: title });
  await expect(item).toBeVisible();
  // Móvil: el título va en su propia línea, legible; debajo, el chip, la fecha y «Asignar».
  await expect(item.getByRole("link")).toHaveCount(0); // E2: ya no es un enlace
  const link = item.locator("button[data-order-id]");
  const assign = item.getByRole("button", { name: /^Asignar/ });
  const [l, a, li] = await Promise.all([link.boundingBox(), assign.boundingBox(), item.boundingBox()]);
  expect(l!.y + l!.height).toBeLessThanOrEqual(a!.y + 1);
  expect(l!.width).toBeGreaterThan(li!.width * 0.75);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/panel-390-oscuro.png`, fullPage: true });

  await item.getByRole("button", { name: /^Asignar/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Técnico").selectOption({ label: "Tomás Técnico" });
  await dialog.getByRole("button", { name: "Guardar asignación" }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(queue.getByRole("listitem").filter({ hasText: title })).toHaveCount(0);
});

test("Móvil: la semana actual empieza por hoy, los días pasados van plegados al final y «+N más» despliega el resto; otras semanas, de lunes a domingo", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  const today = zonedTodayKey();
  const title = `E2E Hoy ${uid()}`;
  // 4 órdenes propias al final del día (Madrid): al menos una queda tras «+N más».
  const late = zonedMidnightToIso(today, 1);
  for (let m = 1; m <= 4; m++) {
    await insertOrder({ title: `${title} ${m}`, scheduled_start: new Date(Date.parse(late) - m * 60_000).toISOString() });
  }
  await login(page);
  await waitForHydration(page);

  const region = page.getByRole("region", { name: new RegExp(formatWeekRange(startOfWeekKey(today)), "i") });
  const days = region.locator(":scope > ol > li");
  await expect(days.first()).toHaveAccessibleName(new RegExp(`^${formatDayLong(today)} \\(hoy\\):`));

  // Issue #37 · criterio 5: título de la Semana en una línea a 390 px, con el mismo nombre accesible.
  const weekTitle = page.getByRole("heading", { level: 2, name: formatWeekRange(startOfWeekKey(today)), exact: true });
  await expect(weekTitle).toBeVisible();
  const lines = await weekTitle.evaluate((el) => {
    const s = getComputedStyle(el);
    return { lines: el.getBoundingClientRect().height / parseFloat(s.lineHeight), overflow: el.scrollWidth - el.clientWidth };
  });
  expect(lines.lines, "una sola línea").toBeLessThan(1.5);
  expect(lines.overflow, "el texto no se sale del título").toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth), "sin desbordar").toBeLessThanOrEqual(390);
  const todayItem = days.first();
  const visibleLinks = todayItem.locator(":scope > ul button[data-order-id]");
  await expect(visibleLinks).toHaveCount(3);
  const total = await todayItem.locator("button[data-order-id]").count(); // incluye las plegadas
  const more = todayItem.getByText(`+${total - 3} más`);
  await expect(more).toBeVisible();
  await expect(todayItem.getByRole("button", { name: new RegExp(`${title} 1`) })).toBeHidden();
  await more.click();
  await expect(todayItem.getByRole("button", { name: new RegExp(`${title} 1`) })).toBeVisible();

  // Días pasados (si los hay en la semana) plegados al final.
  if (weekdayIndex(today) > 0) {
    // Hijo directo y último de la región (los «+N más» de cada día también son <details>).
    const past = region.locator(":scope > details:last-child");
    await expect(past.locator(":scope > summary")).toContainText("Días pasados");
    await expect(past).not.toHaveAttribute("open", "");
    const pastDay = past.getByRole("listitem", { name: new RegExp(`^${formatDayLong(startOfWeekKey(today))}:`) });
    await expect(pastDay).toBeHidden();
    await past.locator(":scope > summary").click();
    await expect(pastDay).toBeVisible();
  }

  // Otra semana: de lunes a domingo, sin plegar.
  await page.getByRole("link", { name: "Semana siguiente" }).click();
  const next = addDaysToKey(startOfWeekKey(today), 7);
  const nextRegion = page.getByRole("region", { name: new RegExp(formatWeekRange(next), "i") });
  await expect(nextRegion.getByRole("listitem").first()).toHaveAccessibleName(new RegExp(`^${formatDayLong(next)}:`));
  await expect(nextRegion.locator("details > summary", { hasText: "Días pasados" })).toHaveCount(0);
});
