import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { createOrder, SEED, signIn } from "../integration/helpers";
import {
  startOfWeekKey,
  zonedMidnightToIso,
  zonedTodayKey,
} from "../../src/lib/work-orders/dates";
import { waitForHydration, passMfa } from "./helpers";

/*
 * Issue #31 — Panel del admin en bento (ARCHITECTURE §6.4); #41 — modal de detalle; #51 — sin calendario (vive en /planning) y «Técnicos en jornada hoy». Usuarios de supabase/seed.sql (solo local).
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
  await passMfa(page);
  await expect(page).toHaveURL(/\/dashboard$/);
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

const randomMonday = () => startOfWeekKey(`${2040 + Math.floor(Math.random() * 59)}-0${1 + Math.floor(Math.random() * 2)}-15`);

const box = async (l: Locator) => (await l.boundingBox())!;

/*
 * Una orden completada ahora: el gráfico «Ganancias vs completadas» de esta semana no cae en el
 * estado vacío aunque el seed no tenga completadas en la semana en curso (p. ej. un lunes; #64
 * movió las del seed a días laborables anteriores para que caigan en turno).
 */
async function completeOneNow() {
  const admin = await signIn("admin@flow.local");
  const id = await createOrder(admin, { status: "assigned", technician_id: SEED.tech1 });
  const tech = await signIn("tecnico1@flow.local");
  for (const status of ["in_progress", "completed"]) {
    await tech.from("work_orders").update({ status, ...(status === "completed" ? { resolution_notes: "Hecho" } : {}) }).eq("id", id).throwOnError();
  }
}

/* #64: la opción del técnico lleva sus horas («Tomás Técnico · 3 h esa semana»); se elige por nombre. */
async function technicianValue(select: Locator, name: string): Promise<string> {
  const option = select.locator("option", { hasText: name });
  await expect(option).toHaveCount(1);
  return (await option.getAttribute("value"))!;
}

/* RN-09 (#64): hora de inicio dentro del turno de hoy del técnico (mañana 07–15, tarde 14–22), en Madrid. */
async function todayInShift(technicianId: string, hourOffset = 0): Promise<string> {
  const admin = await signIn("admin@flow.local");
  const { data } = await admin.rpc("technician_shift_on", { p_technician_id: technicianId, p_date: zonedTodayKey() }).throwOnError();
  const hour = (data === "afternoon" ? 15 : 8) + hourOffset;
  return new Date(Date.parse(zonedMidnightToIso(zonedTodayKey())) + hour * 3_600_000).toISOString();
}

test("«En curso ahora» abre el modal y «Ver N más» despliega (F1); «Programadas · semana» es siempre la actual (F2)", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  const title = `E2E Curso ${uid()}`;
  // RN-09 (#64): días laborables de enero de 1990 a las 09:00 de Madrid (turno de mañana del técnico 1).
  const OLD_WEEKDAYS = ["1990-01-01", "1990-01-02", "1990-01-03", "1990-01-04", "1990-01-05", "1990-01-08", "1990-01-09"];
  const id = await insertOrder({ title, status: "assigned", technician_id: "00000000-0000-4000-b000-000000000001", scheduled_start: `${OLD_WEEKDAYS[0]}T08:00:00Z` });
  const tech = await signIn("tecnico1@flow.local");
  const { error } = await tech.from("work_orders").update({ status: "in_progress" }).eq("id", id);
  if (error) throw new Error(error.message);
  // F1: más de 6 en curso (el seed trae 5): 6 propias más, también antiguas.
  const extra: string[] = [];
  for (let d = 2; d <= 7; d++) {
    const x = await insertOrder({ title: `${title} extra ${d}`, status: "assigned", technician_id: "00000000-0000-4000-b000-000000000001", scheduled_start: `${OLD_WEEKDAYS[d - 1]}T08:00:00Z` });
    const r = await tech.from("work_orders").update({ status: "in_progress" }).eq("id", x);
    if (r.error) throw new Error(r.error.message);
    extra.push(x);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await login(page);
  await waitForHydration(page);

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

  // F2 / #51: «Programadas · semana» es siempre la actual; el panel ignora ?week, ?view y ?month.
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

test("Modal de detalle (1280): desde Pendientes, campos, acciones, foco atrapado, Escape y sin navegar (#41, #51 sin calendario)", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  // Urgente y muy antigua: encabeza la cola de Pendientes (el calendario ya no está en el panel).
  const title = `E2E Modal ${uid()}`;
  const id = await insertOrder({ title, priority: "urgent", scheduled_start: "1994-01-03T09:00:00Z", description: "Descripción E2E del modal" });
  await login(page);
  await waitForHydration(page);

  const card = page.locator(`main [aria-labelledby="pending-queue-label"] button[data-order-id="${id}"]`);
  await card.click();
  const dialog = page.getByRole("dialog", { name: title });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/dashboard$/);
  for (const text of ["Cliente", "Trabajo", "Técnico", "Inicio planificado", "Historial", "Descripción E2E del modal", "Pendiente", "Urgente"]) {
    await expect(dialog.getByText(text, { exact: true }).first(), text).toBeVisible();
  }
  for (const name of [/^Editar/, /^Asignar/, /^Cancelar/]) await expect(dialog.getByRole("button", { name })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Abrir la página de la orden" })).toHaveAttribute("href", `/work-orders/${id}`);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((el) => el.contains(document.activeElement)), `Tab ${i}`).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(card).toBeFocused();
  await expect(page).toHaveURL(/\/dashboard$/);

  const admin = await signIn("admin@flow.local");
  await admin.rpc("cancel_work_order", { p_id: id });
});

test("Bento sin calendario (#51): orden, sin huecos a 1280, una columna a 390, claro/oscuro, sin scroll horizontal; ignora ?week/?view/?month", async ({ page }) => {
  test.slow();
  await completeOneNow();
  await login(page);
  const ids = ["pending-queue-label", "in-progress-label", "scheduled-week-label", "completion-chart-title", "orders-by-type-title", "technicians-today-label"];
  const card = (id: string) => page.locator(`main [aria-labelledby="${id}"]`);
  for (const [width, height] of [[1280, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const url of ["/dashboard", `/dashboard?week=${randomMonday()}&view=month&month=2045-02`]) {
        await page.goto(url);
        await waitForHydration(page);
        const label = `${width} ${scheme} ${url}`;
        // Sin calendario: ni Semana/Mes ni su navegación.
        await expect(page.locator('main [aria-labelledby="week-board-title"]'), label).toHaveCount(0);
        await expect(page.getByRole("navigation", { name: "Vista del calendario" }), label).toHaveCount(0);
        await expect(page.getByRole("region", { name: /^Órdenes de / }), label).toHaveCount(0);
        const b = await Promise.all(ids.map((id) => box(card(id))));
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${label}: sin scroll horizontal`).toBeLessThanOrEqual(width);
        for (const r of b) expect(r.x + r.width, label).toBeLessThanOrEqual(width);
        const [pending, inProgress, scheduled, chart, byType, techs] = b;
        if (width === 390) {
          // Una columna en el orden pedido: Pendientes, En curso, Programadas, gráfico, por tipo (#53), Técnicos.
          for (let i = 1; i < b.length; i++) expect(b[i].y, `${label}: ${ids[i]} debajo de ${ids[i - 1]}`).toBeGreaterThan(b[i - 1].y + b[i - 1].height - 1);
          for (const r of b) expect(Math.abs(r.x - pending.x), label).toBeLessThanOrEqual(1);
          // < sm: filas sin montarse (cajas sin solape).
          const overlap = (p: { x: number; y: number; width: number; height: number }, q: typeof p) =>
            p.x < q.x + q.width - 0.5 && q.x < p.x + p.width - 0.5 && p.y < q.y + q.height - 0.5 && q.y < p.y + p.height - 0.5;
          for (const row of await card("technicians-today-label").getByRole("list", { name: "Técnicos activos hoy" }).locator(":scope > li").all()) {
            const [name, state, count] = await Promise.all([box(row.getByRole("button").first()), box(row.locator(":is([data-state=in_progress], [data-state=assigned], [data-state=free])")), box(row.locator(":scope > span").last())]);
            expect(state.y, `${label}: estado debajo del nombre`).toBeGreaterThanOrEqual(name.y + name.height - 1);
            expect(overlap(name, state) || overlap(name, count) || overlap(state, count), `${label}: fila de técnico montada`).toBe(false);
          }
          for (const row of await card("pending-queue-label").getByRole("list", { name: "Siguientes órdenes pendientes" }).locator(":scope > li").all()) {
            const [date, assign] = await Promise.all([box(row.locator(":scope > p").first()), box(row.getByRole("button", { name: /^Asignar/ }))]);
            expect(overlap(date, assign), `${label}: fecha montada con «Asignar»`).toBe(false);
            expect(date.y, `${label}: fecha en su propia línea`).toBeGreaterThanOrEqual(assign.y + assign.height - 1);
          }
        } else {
          // Izquierda: Pendientes sobre En curso; derecha: Programadas sobre el gráfico; columnas a ras; Técnicos debajo, a todo el ancho.
          expect(Math.abs(inProgress.x - pending.x), label).toBeLessThanOrEqual(1);
          expect(inProgress.y, label).toBeGreaterThan(pending.y + pending.height - 1);
          expect(scheduled.x, label).toBeGreaterThan(pending.x + pending.width - 1);
          expect(Math.abs(scheduled.y - pending.y), label).toBeLessThanOrEqual(1);
          expect(Math.abs(chart.x - scheduled.x), label).toBeLessThanOrEqual(1);
          expect(chart.y, label).toBeGreaterThan(scheduled.y + scheduled.height - 1);
          // #53: «Órdenes por tipo» en la columna derecha, debajo del gráfico de líneas; columnas a ras (sin huecos).
          expect(Math.abs(byType.x - scheduled.x), label).toBeLessThanOrEqual(1);
          expect(byType.y, label).toBeGreaterThan(chart.y + chart.height - 1);
          expect(Math.abs(inProgress.y + inProgress.height - (byType.y + byType.height)), `${label}: columnas a ras`).toBeLessThanOrEqual(2);
          expect(techs.y, label).toBeGreaterThan(Math.max(inProgress.y + inProgress.height, byType.y + byType.height) - 1);
          expect(Math.abs(techs.x - pending.x), label).toBeLessThanOrEqual(1);
          expect(Math.abs(techs.x + techs.width - (scheduled.x + scheduled.width)), `${label}: Técnicos a todo el ancho`).toBeLessThanOrEqual(2);
          // El gráfico ocupa el alto de su tarjeta: su figura llega al pie (sin hueco grande debajo).
          const fig = await box(card("completion-chart-title").getByRole("figure"));
          expect(chart.y + chart.height - (fig.y + fig.height), `${label}: hueco bajo el gráfico`).toBeLessThanOrEqual(40);
        }
      }
    }
  }
  const axe = await new AxeBuilder({ page }).include("main").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
});

test("Bento por ancho de contenido (#51): 768 menú abierto → 1 columna; 1024 menú plegado → 2 columnas; sin scroll horizontal ni gráficos desbordados", async ({ page }) => {
  test.slow();
  await completeOneNow();
  await login(page);
  const ids = ["pending-queue-label", "in-progress-label", "scheduled-week-label", "completion-chart-title", "orders-by-type-title", "technicians-today-label"];
  const card = (id: string) => page.locator(`main [aria-labelledby="${id}"]`);
  const sidebar = page.getByRole("complementary", { name: "Menú lateral" });
  for (const [width, menu, columns] of [[768, "Plegar menú", 1], [1024, "Desplegar menú", 2]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/dashboard");
    await waitForHydration(page);
    if (width === 1024) await sidebar.getByRole("button", { name: "Plegar menú" }).click();
    await expect(sidebar.getByRole("button", { name: menu }), `${width}: estado del menú`).toBeVisible();
    await page.waitForTimeout(300); // transición del menú
    const label = `${width} ${menu === "Plegar menú" ? "abierto" : "plegado"}`;
    const b = await Promise.all(ids.map((id) => box(card(id))));
    const xs = new Set(b.slice(0, 5).map((r) => Math.round(r.x / 4)));
    expect(xs.size, `${label}: columnas`).toBe(columns);
    if (columns === 1) for (let i = 1; i < b.length; i++) expect(b[i].y, `${label}: ${ids[i]} debajo de ${ids[i - 1]}`).toBeGreaterThan(b[i - 1].y + b[i - 1].height - 1);
    else expect(Math.abs(b[1].y + b[1].height - (b[4].y + b[4].height)), `${label}: columnas a ras`).toBeLessThanOrEqual(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${label}: sin scroll horizontal`).toBeLessThanOrEqual(width);
    // Barras de «Programadas · semana» y gráfico de líneas dentro de su tarjeta.
    for (const [id, inner] of [["scheduled-week-label", card("scheduled-week-label").getByRole("img").first()], ["completion-chart-title", card("completion-chart-title").getByRole("figure")], ["orders-by-type-title", card("orders-by-type-title").getByRole("figure")]] as const) {
      const [c, g] = [await box(card(id)), await box(inner)];
      expect(g.x, `${label}: ${id} izq.`).toBeGreaterThanOrEqual(c.x - 1);
      expect(g.x + g.width, `${label}: ${id} der.`).toBeLessThanOrEqual(c.x + c.width + 1);
      expect(await card(id).evaluate((el) => el.scrollWidth - el.clientWidth), `${label}: ${id} sin desbordar`).toBeLessThanOrEqual(1);
    }
  }
});

test("Técnicos en jornada hoy (#51): fila por técnico con estado y n.º; modal accesible con enlaces a la orden; «Ver planificación →» solo en Programadas", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  // #65: solo aparecen los técnicos con turno hoy. Técnico del seed con turno hoy (tecnicoN ↔ b000-…N).
  const admin0 = await signIn("admin@flow.local");
  let n = 0;
  for (let i = 1; i <= 12 && !n; i++) {
    const { data } = await admin0.rpc("technician_shift_on", { p_technician_id: `00000000-0000-4000-b000-${String(i).padStart(12, "0")}`, p_date: zonedTodayKey() });
    if (data) n = i;
  }
  expect(n, "algún técnico del seed con turno hoy").toBeGreaterThan(0);
  const techId = `00000000-0000-4000-b000-${String(n).padStart(12, "0")}`;
  const { data: techRow } = await admin0.from("technicians").select("profile:profiles!inner(full_name)").eq("id", techId).single().throwOnError();
  const techName = (techRow!.profile as unknown as { full_name: string }).full_name;
  // Orden propia de hoy (Madrid) para ese técnico, en curso: su fila debe estar «En curso».
  const title = `E2E Hoy ${uid()}`;
  const start = await todayInShift(techId); // RN-09 (#64): dentro de su turno de hoy
  const end = new Date(Date.parse(start) + 3_600_000).toISOString();
  const id = await insertOrder({ title, status: "assigned", technician_id: techId, scheduled_start: start, scheduled_end: end });
  const tech = await signIn(`tecnico${n}@flow.local`);
  const { error } = await tech.from("work_orders").update({ status: "in_progress" }).eq("id", id);
  if (error) throw new Error(error.message);
  await login(page);
  await waitForHydration(page);

  const cardLoc = page.locator('main [aria-labelledby="technicians-today-label"]');
  const list = cardLoc.getByRole("list", { name: "Técnicos activos hoy" });
  const rows = list.locator(":scope > li");
  // #64 (§6.4): con más de 6 técnicos la lista va plegada; se despliega para ver todas las filas.
  const expandAll = async () => {
    const more = cardLoc.getByRole("button", { name: /^Ver todos \(\d+\)$/ });
    if (await more.count()) await more.click();
  };
  await expandAll();
  expect(await rows.count()).toBeGreaterThanOrEqual(5);
  // «Asignada»: un técnico sin nada en curso hoy recibe una orden de hoy sin iniciar.
  const idle = rows.filter({ hasNotText: "En curso" }).first();
  const idleTech = await idle.getAttribute("data-technician-id");
  const idleStart = await todayInShift(idleTech!, 2); // RN-09 (#64): dentro de su turno de hoy
  const assignedId = await insertOrder({ title: `${title} asignada`, status: "assigned", technician_id: idleTech, scheduled_start: idleStart, scheduled_end: new Date(Date.parse(idleStart) + 3_600_000).toISOString() });
  await page.reload();
  await waitForHydration(page);
  await expandAll();
  await expect(rows.and(page.locator(`[data-technician-id="${idleTech}"]`))).toContainText("Asignada");
  for (const row of await rows.all()) {
    await expect(row).toContainText(/En curso|Asignada|Libre/);
    await expect(row).toContainText(/\d+ (orden|órdenes)$/);
  }
  const row = rows.filter({ hasText: techName });
  await expect(row).toContainText("En curso");
  const trigger = row.getByRole("button").first();
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: new RegExp(techName) });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  const link = dialog.getByRole("link", { name: new RegExp(title) });
  await expect(link).toHaveAttribute("href", `/work-orders/${id}`);
  for (const a of await dialog.getByRole("link").all()) await expect(a).toHaveAttribute("href", /^\/work-orders\/[0-9a-f-]{36}$/);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  // Enlace del modal: navega al detalle.
  await trigger.click();
  await dialog.getByRole("link", { name: new RegExp(title) }).click();
  await expect(page).toHaveURL(new RegExp(`/work-orders/${id}$`));

  // «Ver planificación →» solo en Programadas · semana; Técnicos ya no lo tiene.
  await page.goto("/dashboard");
  await expect(page.locator('main [aria-labelledby="technicians-today-label"]').getByRole("link", { name: /Ver planificación/ })).toHaveCount(0);
  await expect(page.locator("main").getByRole("link", { name: /Ver planificación/ })).toHaveCount(1);
  const planning = page.locator('main [aria-labelledby="scheduled-week-label"]').getByRole("link", { name: /Ver planificación/ });
  await expect(planning).toHaveAttribute("href", "/planning");
  await planning.click();
  await expect(page).toHaveURL(/\/planning$/);

  const admin = await signIn("admin@flow.local");
  await admin.rpc("cancel_work_order", { p_id: id });
  await admin.rpc("cancel_work_order", { p_id: assignedId });
});

test("Gráfico (E3, #49 F-PAN-1 «Ganancias vs completadas»): selector Día/Semana/Mes en ?chart= (#51: sin view/month), valores con ratón y teclado, sin desbordar a 1280 y 390", async ({ page }) => {
  test.slow();
  // Una orden con líneas completada ahora: el gráfico no cae en el estado vacío.
  const admin = await signIn("admin@flow.local");
  const { data: svc } = await admin.rpc("create_service", { p_name: `E2E chart ${Date.now()}`, p_description: null, p_unit_price_cents: 4000, p_vat_rate: 21 });
  const done = await createOrder(admin, { status: "assigned", technician_id: SEED.tech1 });
  expect((await admin.rpc("set_work_order_lines", { p_id: done, p_lines: [{ service_id: svc, quantity: 1 }] })).error).toBeNull();
  const tech = await signIn("tecnico1@flow.local");
  for (const status of ["in_progress", "completed"]) {
    expect((await tech.from("work_orders").update({ status, ...(status === "completed" ? { resolution_notes: "Hecho" } : {}) }).eq("id", done)).error).toBeNull();
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);
  await page.goto("/dashboard");
  await waitForHydration(page);
  const nav = page.getByRole("navigation", { name: "Periodo del gráfico" });
  await expect(nav.getByRole("link", { name: "Día" })).toHaveAttribute("aria-current", "page");
  // #53: el donut también es una figura; se acota a la tarjeta del gráfico de líneas.
  const figure = page.locator('main [aria-labelledby="completion-chart-title"]').getByRole("figure", { name: /^Ganancias sin IVA y órdenes completadas, / });
  await expect(page.locator("#completion-chart-title")).toHaveText("Ganancias vs completadas");
  await expect(figure.getByRole("img")).toHaveCount(5); // lun–vie
  for (const [label, range, count] of [["Semana", "week", 8], ["Mes", "month", 6]] as const) {
    await nav.getByRole("link", { name: label }).click();
    await expect(page).toHaveURL(new RegExp(`/dashboard\\?chart=${range}$`));
    await expect(nav.getByRole("link", { name: label })).toHaveAttribute("aria-current", "page");
    await expect(figure.getByRole("img")).toHaveCount(count);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
  }
  // Valores: ratón y teclado.
  const periods = figure.getByRole("img");
  await periods.first().hover();
  await expect(figure.getByText(/\s€ sin IVA$/)).toBeVisible();
  await page.mouse.move(5, 890);
  await periods.last().focus();
  await expect(figure.getByText(/^\d+ completadas?$/)).toBeVisible();
  await expect(periods.last()).toHaveAccessibleName(/: [\d.,\s]+€ de ganancias, \d+ completadas?$/);
  await expect(figure.getByRole("table")).toHaveCount(1);
  const axe = await new AxeBuilder({ page }).include("main").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);

  // Vuelta a Día: sin ?chart=.
  await nav.getByRole("link", { name: "Día" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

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
  const descBox = row.locator(":scope > div").filter({ hasText: "Descripción breve E2E" });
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
  const durations = await row.evaluate((el) => [el, el.querySelector(":scope > div:has(p.overflow-hidden)") as HTMLElement].map((e) => getComputedStyle(e).transitionDuration));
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
  await dialog.getByLabel("Técnico").selectOption(await technicianValue(dialog.getByLabel("Técnico"), "Tomás Técnico"));
  await dialog.getByRole("button", { name: "Guardar asignación" }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(queue.getByRole("listitem").filter({ hasText: title })).toHaveCount(0);
});

