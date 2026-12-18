import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

import { serviceClient, shiftSlot, signIn } from "../integration/helpers";
import { appStatus, measureContrast, waitForHydration, passMfa } from "./helpers";

/*
 * Issue #67 — Avisos dentro de la app (SPEC F-NOT-1). Trigger, RLS y RPC en
 * tests/integration/notifications.test.ts. Aquí: campana con contador accesible, lista paginada,
 * abrir → orden, «Marcar todo como leído», orden reasignada sin enlace, 390 px, oscuro y admin sin campana.
 * Cada test usa un técnico propio (contadores deterministas) con franjas en una semana lejana.
 */

const CLIENT = "00000000-0000-4000-c000-000000000001";
const TECH2 = "00000000-0000-4000-b000-000000000002";
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const BADGE = 'nav[aria-label="Navegación principal"] a[href="/my-orders/notifications"] span[aria-hidden="true"].absolute';

const nav = (page: Page) => page.getByRole("navigation", { name: "Navegación principal" });
const bell = (page: Page) => nav(page).getByRole("link", { name: /^Avisos/ });
const badge = (page: Page) => bell(page).locator('span[aria-hidden="true"]').filter({ hasText: /^\d+\+?$/ });

/* #132: en móvil la campana está en el menú oculto; el contador se ve también en el botón de la barra. */
const menuButton = (page: Page) => page.getByRole("button", { name: /^(Plegar|Desplegar) menú/ });
async function openMenu(page: Page) {
  await waitForHydration(page);
  await menuButton(page).click();
  await expect(bell(page)).toBeVisible();
}

let admin: SupabaseClient;

test.beforeAll(async () => {
  admin = await signIn("admin@flow.local");
});

async function newTech(): Promise<{ techId: string; email: string; password: string }> {
  const service = serviceClient();
  const email = `aviso-e2e-${randomUUID()}@flow.local`;
  const password = `Aa1!${randomUUID()}`;
  const { data: user, error } = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !user.user) throw new Error(`crear usuario: ${error?.message}`);
  await admin.from("profiles").insert({ id: user.user.id, full_name: "Técnico avisos E2E", role: "technician" }).throwOnError();
  const t = await admin.from("technicians").insert({ profile_id: user.user.id }).select("id").single();
  if (t.error) throw new Error(t.error.message);
  const days = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, shift: "morning" }));
  await admin.rpc("set_technician_week", { p_technician_id: t.data.id, p_days: days }).throwOnError();
  return { techId: t.data.id, email, password };
}

async function order(technicianId: string, title: string): Promise<{ id: string; code: string }> {
  const slot = shiftSlot();
  const { data, error } = await admin.rpc("create_work_order", {
    p_client_id: CLIENT, p_title: title, p_description: null, p_priority: "medium", p_type: "other",
    p_scheduled_start: slot.start, p_scheduled_end: slot.end, p_technician_id: technicianId,
  });
  if (error) throw new Error(`crear orden: ${error.message}`);
  return data[0] as { id: string; code: string };
}

async function login(page: Page, email: string, password: string, landing: RegExp) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
  await expect(page).toHaveURL(landing);
  await waitForHydration(page);
}

test.describe("técnico (390px)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("campana con contador accesible, paginación de 10, abrir lleva a la orden, reasignada sin enlace y marcar todo", async ({ page }) => {
    const t = await newTech();
    const orders = [];
    for (let i = 0; i < 11; i++) orders.push(await order(t.techId, `E2E Aviso ${i} ${randomUUID().slice(0, 6)}`));
    // La más reciente: asignada a este técnico y reasignada a otro → aviso sin enlace.
    const moved = await order(t.techId, `E2E Aviso movida ${randomUUID().slice(0, 6)}`);
    await admin.rpc("assign_work_order", { p_id: moved.id, p_technician_id: TECH2 }).throwOnError();

    await login(page, t.email, t.password, /\/my-orders$/);
    await expect(menuButton(page)).toHaveAccessibleName("Desplegar menú, 12 avisos sin leer");
    await expect(menuButton(page).getByText("12", { exact: true })).toBeVisible();
    expect((await measureContrast(page, '.flow-topbar button span[aria-hidden="true"].absolute')).ratio).toBeGreaterThanOrEqual(4.5);
    await openMenu(page);
    await expect(bell(page)).toHaveAccessibleName(/12 avisos sin leer/);
    await expect(badge(page)).toHaveText("12");
    // Tema claro (por defecto): contador legible.
    expect((await measureContrast(page, BADGE)).ratio).toBeGreaterThanOrEqual(4.5);

    await bell(page).click();
    await expect(page).toHaveURL(/\/my-orders\/notifications$/);
    await expect(page.getByRole("heading", { level: 1, name: "Avisos" })).toBeVisible();
    // Solo la campana marcada como actual (ruta más larga).
    await openMenu(page);
    await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(1);
    await expect(bell(page)).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("Escape");

    const rows = page.getByRole("list", { name: "Avisos", exact: true }).getByRole("listitem");
    await expect(rows).toHaveCount(10);
    // 390 sin desborde horizontal.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    // Reasignada: primera (más reciente), sin enlace a la orden y con «Marcar como leído».
    const movedRow = rows.first();
    await expect(movedRow).toContainText("Orden asignada que ya no está a tu cargo");
    await expect(movedRow).not.toContainText(moved.code);
    await expect(movedRow.getByRole("button", { name: "Marcar como leído" })).toBeVisible();
    await expect(movedRow.getByRole("button", { name: /Orden asignada:/ })).toHaveCount(0);

    // Página 2: el aviso restante (el más antiguo).
    await page.goto("/my-orders/notifications?page=2");
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: orders[0].code })).toHaveCount(1);

    // Abrir un aviso → su orden; el contador baja a 11.
    await page.getByRole("button", { name: new RegExp(orders[0].code) }).click();
    await expect(page).toHaveURL(new RegExp(`/my-orders/${orders[0].id}$`));
    await expect(menuButton(page)).toHaveAccessibleName("Desplegar menú, 11 avisos sin leer");
    await openMenu(page);
    await expect(bell(page)).toHaveAccessibleName(/11 avisos sin leer/);
    await expect(badge(page)).toHaveText("11");

    // Marcar todo → 0: sin número visible ni texto de no leídos.
    await bell(page).click();
    await expect(page).toHaveURL(/\/my-orders\/notifications$/);
    await page.getByRole("button", { name: "Marcar todo como leído" }).click();
    await expect(appStatus(page).filter({ hasText: "Todos los avisos están marcados como leídos." })).toBeVisible();
    await expect(menuButton(page)).toHaveAccessibleName("Desplegar menú");
    await openMenu(page);
    await expect(badge(page)).toHaveCount(0);
    await expect(bell(page)).not.toHaveAccessibleName(/sin leer/);
    await expect(page.getByRole("button", { name: "Marcar todo como leído" })).toBeDisabled();
  });
});

test("tema oscuro: lista de avisos sin violaciones de axe y contador legible", async ({ page }) => {
  const t = await newTech();
  await order(t.techId, `E2E Aviso oscuro ${randomUUID().slice(0, 6)}`);
  await page.emulateMedia({ colorScheme: "dark" });
  await login(page, t.email, t.password, /\/my-orders$/);
  await page.goto("/my-orders/notifications");
  await waitForHydration(page);
  await expect(badge(page)).toHaveText("1");
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  const { ratio } = await measureContrast(page, BADGE);
  expect(ratio).toBeGreaterThanOrEqual(4.5);
});

test("el admin no ve la campana ni accede a los avisos", async ({ page }) => {
  await login(page, "admin@flow.local", "flow-dev-123", /\/dashboard$/);
  await expect(nav(page).getByRole("link", { name: /Avisos/ })).toHaveCount(0);
  await page.goto("/my-orders/notifications");
  await expect(page).toHaveURL(/\/dashboard$/);
});
