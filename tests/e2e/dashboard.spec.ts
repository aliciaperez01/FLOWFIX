import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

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
import { measureContrast, waitForHydration } from "./helpers";

/*
 * Issue #31 — Panel del admin en bento (ARCHITECTURE §6.4). Usuarios de supabase/seed.sql (solo local).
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

test("Semana: orden en su día y hora Madrid, sábado solo con órdenes, navegación ±semana y enlace al detalle; «Sin asignar» AA", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  // Semana lejana y aleatoria (enero/febrero, UTC+1) para no chocar con otras ejecuciones.
  const monday = startOfWeekKey(`${2040 + Math.floor(Math.random() * 59)}-0${1 + Math.floor(Math.random() * 2)}-15`);
  const day = (n: number) => addDaysToKey(monday, n);
  const board = (m: string) => page.getByRole("region", { name: new RegExp(formatWeekRange(m), "i") });
  const title = `E2E Panel ${uid()}`;
  const id = await insertOrder({ title, priority: "urgent", scheduled_start: `${day(2)}T08:15:00Z` }); // mié 09:15 Madrid
  // 7 órdenes el jueves: más de 6 → la lista del día hace scroll propio.
  for (let h = 8; h < 15; h++) await insertOrder({ title: `${title} jue ${h}`, scheduled_start: `${day(3)}T${String(h).padStart(2, "0")}:00:00Z` });
  await login(page);

  if (SHOTS) {
    await waitForHydration(page);
    await page.screenshot({ path: `${SHOTS}/panel-1280-claro.png`, fullPage: true });
  }

  await page.goto(`/dashboard?week=${day(3)}`); // jueves → se normaliza al lunes
  await waitForHydration(page);
  await expect(board(monday)).toBeVisible();
  await expect(board(monday).locator("ol > li")).toHaveCount(5);
  const wed = board(monday).getByRole("listitem", { name: `${formatDayLong(day(2))}: 1 orden`, exact: true });
  const card = wed.getByRole("link", { name: new RegExp(title) });
  await expect(card).toContainText("09:15");
  await expect(card).toContainText("Sin asignar");
  await expect(card).toHaveAttribute("data-urgent", "true");

  // Cada columna mide lo que su contenido; con > 6 órdenes, scroll interno accesible con teclado.
  const column = (n: number) => board(monday).getByRole("listitem", { name: new RegExp(`^${formatDayLong(day(n))}:`) });
  const monH = (await column(0).boundingBox())!.height;
  const thuH = (await column(3).boundingBox())!.height;
  expect(monH).toBeLessThan(thuH / 3);
  const thuList = column(3).getByRole("list", { name: `Órdenes del ${formatDayLong(day(3))}` });
  await expect(thuList).toHaveAttribute("tabindex", "0");
  expect(await thuList.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await thuList.focus();
  await page.keyboard.press("End");
  await expect.poll(() => thuList.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect(column(2).getByRole("list", { name: /^Órdenes del/ })).toHaveCount(0);

  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(400); // transición de color del tema
    const m = await measureContrast(page, `a[href="/work-orders/${id}"] .text-err-fg`);
    expect(m.ratio, `«Sin asignar» ${scheme}: ${JSON.stringify(m)}`).toBeGreaterThanOrEqual(4.5);
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.waitForTimeout(400); // transición de vuelta al claro antes de axe
  const axe = await new AxeBuilder({ page }).include("main").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);

  // Siguiente / anterior por ?week=.
  await page.getByRole("link", { name: "Semana siguiente" }).click();
  await expect(page).toHaveURL(new RegExp(`week=${day(7)}`));
  await expect(board(day(7))).toBeVisible();
  await page.getByRole("link", { name: "Semana anterior" }).click();
  await expect(page).toHaveURL(new RegExp(`week=${monday}`));

  // El sábado aparece al tener una orden.
  await insertOrder({ title: `${title} sáb`, scheduled_start: `${day(5)}T10:00:00Z` });
  await page.reload();
  await expect(board(monday).locator("ol > li")).toHaveCount(6);

  // Enlace al detalle.
  await card.click();
  await expect(page).toHaveURL(new RegExp(`/work-orders/${id}$`), { timeout: 20_000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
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
  const link = item.getByRole("link");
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
  const visibleLinks = todayItem.locator(":scope > ul a");
  await expect(visibleLinks).toHaveCount(3);
  const total = await todayItem.locator("a").count(); // incluye las plegadas
  const more = todayItem.getByText(`+${total - 3} más`);
  await expect(more).toBeVisible();
  await expect(todayItem.getByRole("link", { name: new RegExp(`${title} 1`) })).toBeHidden();
  await more.click();
  await expect(todayItem.getByRole("link", { name: new RegExp(`${title} 1`) })).toBeVisible();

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
