import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";

import { madridToIso, serviceClient, shiftSlot, signIn } from "../integration/helpers";
import { appStatus, gotoWithSystemTheme, THEMES, waitForHydration } from "./helpers";

/*
 * Issue #122 — Panel del técnico en bento (ARCHITECTURE §6.4, F-OT-4/5). Agrupación en
 * tests/unit/my-orders-groups.test.ts; lista móvil en technician-orders.spec.ts.
 * Técnico propio con turno de mañana ayer, hoy y mañana (RN-09): no depende del día ni de la hora.
 */

const CLIENT = "00000000-0000-4000-c000-000000000001";
const CLIENT_NAME = "Talleres Guadalquivir S.L.";
const ADDRESS = "C/ Ejemplo 1, Sevilla";
const TECH2 = "00000000-0000-4000-b000-000000000002";
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const SHOTS = process.env.BENTO_SHOTS; // carpeta de capturas (opcional)
const LONG = "Revisión de electroencefalografistasupercalifragilístico en la sala de máquinas";

const dayKey = (offset: number) => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
  return new Date(Date.parse(`${today}T12:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
};
const isoWeekday = (day: string) => ((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

const run = randomUUID().slice(0, 6);
const title = (name: string) => `${name} ${run}`;
let email: string;
let password: string;

// Todos los tests comparten técnico y van en orden en un solo worker (el último inicia órdenes).
test.describe.configure({ mode: "default" });

async function seedOrder(admin: SupabaseClient, technician: string, name: string, start: string, end: string, priority = "medium") {
  const { data, error } = await admin.rpc("create_work_order", {
    p_client_id: CLIENT, p_title: title(name), p_description: null, p_priority: priority, p_type: "other",
    p_scheduled_start: start, p_scheduled_end: end, p_technician_id: technician,
  });
  if (error) throw new Error(`crear orden ${name}: ${error.message}`);
  return (data[0] as { id: string }).id;
}

/* RN-09 no deja asignar sin fecha: se simula un dato anterior a la regla, sin triggers (como en dashboard.test.ts). */
function clearSchedule(id: string) {
  const container = execSync('docker ps --filter "name=supabase_db_" --format "{{.Names}}"', { encoding: "utf8" })
    .trim().split(/\r?\n/)[0];
  const sql = `begin; set local session_replication_role = replica; update public.work_orders set scheduled_start = null, scheduled_end = null where id = '${id}'; commit;`;
  execSync(`docker exec ${container} psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "${sql}"`, { stdio: "ignore" });
}

test.beforeAll(async () => {
  const admin = await signIn("admin@flow.local");
  email = `bento-e2e-${randomUUID()}@flow.local`;
  password = `Aa1!${randomUUID()}`;
  const { data: user, error } = await serviceClient().auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !user.user) throw new Error(`crear usuario: ${error?.message}`);
  await admin.from("profiles").insert({ id: user.user.id, full_name: "Técnico bento E2E", role: "technician" }).throwOnError();
  const { data: tech } = await admin.from("technicians").insert({ profile_id: user.user.id }).select("id").single().throwOnError();
  const days = [-1, 0, 1].map((offset) => ({ weekday: isoWeekday(dayKey(offset)), shift: "morning" }));
  await admin.rpc("set_technician_week", { p_technician_id: tech!.id, p_days: days }).throwOnError();

  const at = (offset: number, hour: number) => madridToIso(`${dayKey(offset)}T${String(hour).padStart(2, "0")}:00`);
  const add = (name: string, offset: number, hour: number, priority?: string) =>
    seedOrder(admin, tech!.id, name, at(offset, hour), at(offset, hour + 1), priority);

  // Hoy: 7 órdenes creadas fuera de orden; la urgente es la penúltima por hora.
  for (const hour of [9, 7, 13, 8, 11, 10]) await add(`Hoy ${hour}`, 0, hour);
  await add("Hoy urgente 12", 0, 12, "urgent");
  await add("Atrasada urgente", -1, 9, "urgent");
  await add(LONG, 1, 9);
  clearSchedule(await add("Sin planificar", 1, 10));
  const started = await add("Ya iniciada", 1, 11, "high");
  const own = await signIn(email, password);
  const update = await own.from("work_orders").update({ status: "in_progress" }).eq("id", started);
  if (update.error) throw new Error(`iniciar: ${update.error.message}`);
  const slot = shiftSlot();
  await seedOrder(admin, TECH2, "Orden ajena", slot.start, slot.end, "urgent");
});

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(/\/my-orders$/);
  await waitForHydration(page);
}

const block = (page: Page, name: string) => page.getByRole("article", { name: new RegExp(`^${name} \\d+$`) });
const list = (page: Page) => page.getByRole("list", { name: "Tareas pendientes", exact: true });
/* «Activas» por debajo de 1024 px: región con una lista por grupo (F-OT-4, §6.4). */
const grouped = (page: Page) => page.getByRole("region", { name: "Tareas pendientes", exact: true });
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("CA-1: bento solo en «Activas» y desde 1024 px; por debajo, la lista agrupada, y en las otras vistas, la lista", async ({ page }) => {
  await login(page);
  for (const [width, bento] of [[1024, true], [1023, false], [390, false]] as const) {
    await page.setViewportSize({ width, height: 844 });
    await expect(block(page, "Hoy"), `bento a ${width}`).toBeVisible({ visible: bento });
    await expect(grouped(page), `lista a ${width}`).toBeVisible({ visible: !bento });
  }
  // Los mismos datos que el bento: un grupo por bloque, en orden, y cada orden una sola vez.
  await expect(grouped(page).getByRole("heading", { level: 2 })).toHaveText([/^En curso$/, /^Atrasadas$/, /^Hoy$/, /./, /^Sin fecha$/]);
  await expect(grouped(page).getByRole("list", { name: "Hoy", exact: true }).getByRole("listitem")).toHaveCount(7);
  await expect(grouped(page).getByRole("listitem")).toHaveCount(11);
  await expect.poll(() => overflow(page)).toBe(0);
  if (SHOTS) {
    await page.reload();
    await waitForHydration(page);
    await page.screenshot({ path: `${SHOTS}/movil-390.png` });
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/my-orders?view=all");
  await expect(list(page)).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(0);
  await page.goto("/my-orders?view=completed");
  await expect(page.getByText(title("Hoy 7"))).toHaveCount(0);
  await expect(page.getByRole("article")).toHaveCount(0);
});

test("CA-3 y CA-6: cada bloque con sus datos, urgentes, plegado a 6 y enlaces; sin órdenes ajenas ni precios", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);

  const inProgress = block(page, "En curso");
  await expect(inProgress).toContainText(title("Ya iniciada"));
  await expect(inProgress).toContainText(/OT-\d{6}/);
  await expect(inProgress).toContainText("11:00–12:00");
  await expect(inProgress).toContainText(ADDRESS);
  await expect(inProgress.getByRole("link", { name: /^Abrir y completar/ })).toHaveAttribute("href", /^\/my-orders\/[0-9a-f-]{36}$/);

  // Hoy por hora (no por prioridad), con franja, cliente y dirección; plegado a 6.
  const today = block(page, "Hoy");
  const rows = today.getByRole("listitem");
  await expect(rows).toHaveCount(6);
  await today.getByRole("button", { name: "Ver todos (7)" }).click();
  await expect(rows).toHaveCount(7);
  const names = ["Hoy 7", "Hoy 8", "Hoy 9", "Hoy 10", "Hoy 11", "Hoy urgente 12", "Hoy 13"];
  for (const [index, name] of names.entries()) {
    const hour = 7 + index;
    const pad = (n: number) => String(n).padStart(2, "0");
    await expect(rows.nth(index)).toContainText(title(name));
    await expect(rows.nth(index)).toContainText(`${pad(hour)}:00–${pad(hour + 1)}:00`);
    await expect(rows.nth(index)).toContainText(CLIENT_NAME);
    await expect(rows.nth(index)).toContainText(ADDRESS);
  }

  // Urgente (§6.3): borde rojo de 2 px con el token --p-urgent; el resto, sin él.
  const outline = (row: typeof rows) => row.evaluate((el) => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = "var(--p-urgent)";
    const urgent = getComputedStyle(probe).color;
    probe.remove();
    const cs = getComputedStyle(el);
    return cs.outlineStyle === "solid" && cs.outlineWidth === "2px" && cs.outlineColor === urgent;
  });
  const overdue = block(page, "Atrasadas");
  await expect(overdue.getByRole("listitem")).toHaveCount(1);
  expect(await outline(overdue.getByRole("listitem"))).toBe(true);
  expect(await outline(rows.nth(5))).toBe(true);
  expect(await outline(rows.nth(0))).toBe(false);

  const upcoming = block(page, "Próximos días");
  await expect(upcoming.getByRole("heading", { level: 3 })).toHaveCount(2);
  await expect(upcoming.getByRole("heading", { level: 3 }).last()).toHaveText("Sin fecha · 1");

  const main = page.getByRole("main");
  await expect(main).not.toContainText(title("Orden ajena"));
  await expect(main).not.toContainText("€");
  if (SHOTS) await gotoWithSystemTheme(page, "/my-orders", "dark").then(() => page.screenshot({ path: `${SHOTS}/bento-1280-oscuro.png`, fullPage: true }));

  await block(page, "Atrasadas").getByRole("link", { name: title("Atrasada urgente") }).click();
  await expect(page).toHaveURL(/\/my-orders\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: title("Atrasada urgente") })).toBeVisible();
});

test("CA-5: axe en claro y oscuro a 1280 y sin scroll horizontal a 1024 y 1280, también con texto al 200 %", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);
  for (const theme of THEMES) {
    await gotoWithSystemTheme(page, "/my-orders", theme);
    const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), theme).toEqual([]);
  }
  for (const size of ["100%", "200%"]) {
    if (size === "200%") await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
    for (const width of [1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(250); // transición del menú
      expect(await overflow(page), `${width} a ${size}`).toBe(0);
      // Nada se sale de su tarjeta (aunque un ancestro lo recorte).
      const spilled = await page.getByRole("article").evaluateAll((cards) => cards.flatMap((card) => {
        const right = card.getBoundingClientRect().right;
        return [...card.querySelectorAll("a, button, li, p")]
          .filter((el) => el.getBoundingClientRect().right > right + 1)
          .map((el) => el.textContent);
      }));
      expect(spilled, `${width} a ${size}`).toEqual([]);
    }
  }
});

test("CA-4: «Iniciar» con confirmación; cancelar devuelve el foco y al iniciar pasa a «En curso»", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);
  const inProgress = block(page, "En curso");

  // «Hoy 7» desde Hoy y, después, la única atrasada: su bloque entero desaparece.
  for (const [from, name, count] of [["Hoy", "Hoy 7", 2], ["Atrasadas", "Atrasada urgente", 3]] as const) {
    const start = block(page, from).getByRole("listitem").filter({ hasText: title(name) }).getByRole("button", { name: /^Iniciar/ });
    const dialog = page.getByRole("dialog");
    if (from === "Hoy") {
      await start.click();
      await expect(dialog).toContainText("¿Iniciar la orden");
      await dialog.getByRole("button", { name: "Volver" }).click();
      await expect(dialog).toBeHidden();
      await expect(start).toBeFocused();
      await expect(inProgress).not.toContainText(title(name));
    }
    await start.click();
    await dialog.getByRole("button", { name: "Iniciar", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(inProgress).toContainText(title(name));
    await expect(appStatus(page).filter({ hasText: /^Orden OT-\S+ iniciada\.$/ })).toBeVisible();
    await expect(inProgress.getByRole("heading", { level: 2, name: `En curso ${count}` })).toBeFocused();
    await expect(block(page, from).getByText(title(name))).toHaveCount(0);
  }
  await expect(block(page, "Atrasadas")).toHaveCount(0);
});
