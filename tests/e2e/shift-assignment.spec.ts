import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

import { serviceClient, signIn } from "../integration/helpers";
import { addDaysToKey, startOfWeekKey, zonedLocalToIso, zonedTodayKey } from "../../src/lib/work-orders/dates";
import { waitForHydration, passMfa } from "./helpers";

/*
 * Issue #64 — Asignación por turno (SPEC F-OT-2, RN-09) y plegado a 6 (ARCHITECTURE §6.4).
 * El bloqueo en BD y la lista de asignables: tests/integration/shift-assignment.test.ts.
 * Aquí solo lo que requiere navegador: el selector del formulario y los bloques plegados.
 */

const PASSWORD = "flow-dev-123";
const CLIENT = "00000000-0000-4000-c000-000000000001";
const TECH7 = "00000000-0000-4000-b000-000000000007"; // tarde, libra lunes y martes
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
const madrid = (local: string) => zonedLocalToIso(local) as string;
/* Lunes aleatorio de invierno (CET) entre 2040 y 2098. */
const farMonday = () => startOfWeekKey(`${2040 + Math.floor(Math.random() * 59)}-0${1 + Math.floor(Math.random() * 2)}-15`);
const isoWeekday = (day: string) => ((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@flow.local");
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function createTechnician(name: string, weekdays: number[]) {
  const admin = await signIn("admin@flow.local");
  const { data: user, error } = await serviceClient().auth.admin.createUser({
    email: `asig-e2e-${randomUUID()}@flow.local`, password: `Aa1!${randomUUID()}`, email_confirm: true,
  });
  if (error || !user.user) throw new Error(`crear usuario: ${error?.message}`);
  await admin.from("profiles").insert({ id: user.user.id, full_name: name, role: "technician" }).throwOnError();
  const t = await admin.from("technicians").insert({ profile_id: user.user.id }).select("id").single();
  if (t.error) throw new Error(t.error.message);
  const days = [...new Set(weekdays)].map((weekday) => ({ weekday, shift: "morning" }));
  await admin.rpc("set_technician_week", { p_technician_id: t.data.id, p_days: days }).throwOnError();
  return t.data.id as string;
}

test("F-OT-2 / RN-09: el selector de técnico solo ofrece los que tienen turno en la franja (sin fecha, ninguno) y avisa del motivo", async ({ page }) => {
  const admin = await signIn("admin@flow.local");
  const { data: t7 } = await admin.from("technicians").select("profile:profiles!inner(full_name)").eq("id", TECH7).single();
  const tech7Name = (t7!.profile as unknown as { full_name: string }).full_name;
  const monday = farMonday();
  const saturday = addDaysToKey(monday, 5);
  await login(page);
  await page.goto("/work-orders");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Nueva orden" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva orden" });
  const select = dialog.getByLabel("Técnico");
  const technicianOptions = () => select.locator("option:not([value=''])");

  // Sin fecha: ningún técnico y la ayuda lo explica.
  await expect(technicianOptions()).toHaveCount(0);
  await expect(dialog.getByText("Indica el inicio planificado para ver los técnicos con turno en esa franja.")).toBeVisible();

  // Lunes 09:00–10:00: Tomás (lun–vie mañana) sí, con sus horas de esa semana; el técnico 7 (libra el lunes) no.
  await dialog.getByLabel("Inicio planificado").fill(`${monday}T09:00`);
  await dialog.getByLabel("Fin planificado").fill(`${monday}T10:00`);
  await expect(select.locator("option", { hasText: /^Tomás Técnico · [\d,]+ h esa semana$/ })).toHaveCount(1);
  await expect(select.locator("option", { hasText: tech7Name })).toHaveCount(0);
  await select.selectOption({ label: (await select.locator("option", { hasText: "Tomás Técnico" }).innerText()).trim() });

  // Sábado: Tomás libra → desaparece de la lista y se avisa del motivo (sin códigos internos).
  await dialog.getByLabel("Inicio planificado").fill(`${saturday}T09:00`);
  await dialog.getByLabel("Fin planificado").fill(`${saturday}T10:00`);
  const warning = dialog.getByRole("alert").filter({ hasText: "Tomás Técnico" });
  await expect(warning).toContainText("no está disponible");
  await expect(warning).not.toContainText(/SHIFT_|RN-|23514/);
  await expect(select.locator("option", { hasText: "Tomás Técnico" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Asignar una orden pendiente sin fecha: no hay técnicos que ofrecer.
  const title = `E2E SinFecha ${uid()}`;
  await admin.from("work_orders").insert({ client_id: CLIENT, title, type: "other", created_by: "00000000-0000-4000-a000-000000000001" }).throwOnError();
  await page.goto(`/work-orders?q=${encodeURIComponent(title)}`);
  await waitForHydration(page);
  await page.getByRole("button", { name: /Asignar/ }).first().click();
  const assign = page.getByRole("dialog");
  await expect(assign.getByLabel("Técnico").locator("option:not([value=''])")).toHaveCount(0);
  await expect(assign.getByLabel("Técnico")).toContainText("Sin fecha: no hay técnicos que ofrecer");
});

test("§6.4: bloques con más de 6 elementos plegados a 6 con «Ver todos (n)» (Pendientes, Técnicos en jornada hoy, Carga de trabajo en Día)", async ({ page }) => {
  test.slow();
  const tag = `E2E Pliega ${uid()}`;
  const admin = await signIn("admin@flow.local");
  // Datos propios para que haya más de 6 sea cual sea el día: 7 pendientes y 2 técnicos con turno hoy y el lunes lejano.
  const today = zonedTodayKey();
  const monday = farMonday();
  for (let i = 0; i < 2; i++) await createTechnician(`${tag} T${i}`, [isoWeekday(today), 1]);
  const pending: string[] = [];
  for (let i = 0; i < 7; i++) {
    const { data } = await admin.from("work_orders")
      .insert({ client_id: CLIENT, title: `${tag} P${i}`, type: "other", created_by: "00000000-0000-4000-a000-000000000001", scheduled_start: madrid(`${monday}T09:00`) })
      .select("id").single().throwOnError();
    pending.push(data!.id);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await login(page);
  await waitForHydration(page);

  for (const listName of ["Siguientes órdenes pendientes", "Técnicos activos hoy"]) {
    const list = page.getByRole("list", { name: listName });
    const items = list.locator(":scope > li");
    await expect(items).toHaveCount(6);
    const toggle = page.locator(`button[aria-controls="${await list.getAttribute("id")}"]`);
    await expect(toggle).toHaveText(/^Ver todos \((\d+)\)$/);
    const total = Number((await toggle.innerText()).match(/\d+/)![0]);
    expect(total, listName).toBeGreaterThan(6);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveText("Ver menos");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(items).toHaveCount(total);
    await toggle.click();
    await expect(items).toHaveCount(6);
  }

  // Carga de trabajo (vista Día): mismas columnas visibles que filas; el mismo botón las despliega.
  await page.goto(`/planning?view=day&date=${monday}`);
  await waitForHydration(page);
  const visibleWorkload = () =>
    page.locator("#planning-workload-list tbody tr").evaluateAll((trs) =>
      trs.filter((tr) => getComputedStyle(tr).display !== "none").map((tr) => tr.querySelector("th")!.textContent!.trim()),
    );
  const toggle = page.locator('button[aria-controls*="planning-workload-list"]');
  await expect(toggle).toHaveText(/^Ver todos \(\d+\)$/);
  const total = Number((await toggle.innerText()).match(/\d+/)![0]);
  expect(total).toBeGreaterThan(6);
  expect(await visibleWorkload()).toHaveLength(6);
  await toggle.click();
  await expect.poll(async () => (await visibleWorkload()).length).toBe(total);
  // Sigue el filtro de estado: con «Descanso», solo columnas de técnicos en descanso.
  await page.goto(`/planning?view=day&date=${monday}&status=rest`);
  await waitForHydration(page);
  const restRows = await page.getByRole("listitem", { name: /, descanso, / }).filter({ visible: true })
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")!.split(":")[0]));
  expect(await visibleWorkload()).toEqual(restRows);

  for (const id of pending) await admin.rpc("cancel_work_order", { p_id: id });
});
