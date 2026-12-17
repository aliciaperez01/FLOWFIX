import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { serviceClient } from "../integration/helpers";
import { appStatus, openRow, passMfa } from "./helpers";

/*
 * Issue #63 — Turnos (SPEC F-TEC-3/4, RN-09). CA-5: el admin edita la semana tipo y
 * añade/quita excepciones con mensajes en español, sin desborde a 390; el técnico no entra.
 * El técnico se crea aquí (service role, Supabase local) con semana L–V mañana.
 */

const PASSWORD = "flow-dev-123";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
  await expect(page).not.toHaveURL(/\/login$/);
}

/* Martes y miércoles (YYYY-MM-DD) de dentro de 3 semanas. */
function futureDays() {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 21);
  const iso = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - (iso - 1) + 1);
  const tue = d.toISOString().slice(0, 10);
  d.setUTCDate(d.getUTCDate() + 1);
  return { tue, wed: d.toISOString().slice(0, 10) };
}

async function seedTechnicianWithOrder(name: string, orderDate: string) {
  const db = serviceClient();
  const { data: user, error } = await db.auth.admin.createUser({
    email: `e2e-turnos-${randomUUID()}@flow.local`, password: `Aa1!${randomUUID()}`, email_confirm: true,
  });
  if (error || !user.user) throw new Error(`crear usuario: ${error?.message}`);
  await db.from("profiles").insert({ id: user.user.id, full_name: name, role: "technician" }).throwOnError();
  const { data: tech } = await db.from("technicians").insert({ profile_id: user.user.id, specialty: "E2E" }).select("id").single().throwOnError();
  await db.from("technician_shifts")
    .insert([1, 2, 3, 4, 5].map((weekday) => ({ technician_id: tech!.id, weekday, shift: "morning" }))).throwOnError();
  const { data: client } = await db.from("clients").insert({ name: `Cliente ${name}` }).select("id").single().throwOnError();
  await db.from("work_orders").insert({
    title: "Orden E2E turnos", type: "other", client_id: client!.id, created_by: "00000000-0000-4000-a000-000000000001",
    status: "assigned", technician_id: tech!.id,
    scheduled_start: `${orderDate}T10:00:00Z`, scheduled_end: `${orderDate}T12:00:00Z`,
  }).throwOnError();
  return tech!.id as string;
}

test("CA-5: el admin edita la semana y las excepciones con mensajes claros; sin desborde a 390", async ({ page }) => {
  const id = `${Date.now().toString(36)}`.toUpperCase();
  const name = `E2E Turnos ${id}`;
  const { tue, wed } = futureDays();
  await seedTechnicianWithOrder(name, tue);

  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, "admin@flow.local");
  await page.goto(`/technicians?q=${id}`);
  const dialog = await openRow(page, "Técnicos", name);
  await dialog.getByRole("link", { name: /Turnos/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Turnos de ${name}` })).toBeVisible();

  // Semana: un sexto día se avisa y no se puede guardar; L–J + S sí.
  await page.getByLabel("Sábado").selectOption("morning");
  await expect(page.getByText(/6 días con turno · 1 libre\. .*máximo 5 días/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar semana" })).toBeDisabled();
  await page.getByLabel("Viernes").selectOption("");
  await page.getByRole("button", { name: "Guardar semana" }).click();
  await expect(appStatus(page)).toContainText(`Semana tipo de «${name}» guardada.`);

  // Excepción: libre en un día con órdenes → mensaje claro; en otro día, se añade y se quita.
  await page.getByLabel("Fecha").fill(tue);
  await page.getByLabel("Motivo").fill("Vacaciones");
  await page.getByRole("button", { name: "Añadir excepción" }).click();
  await expect(page.getByRole("region", { name: "Excepciones" }).getByRole("alert")).toContainText("Reasígnalas antes de dejarlo libre");

  await page.getByLabel("Fecha").fill(wed);
  await page.getByLabel("Motivo").fill("Vacaciones");
  await page.getByRole("button", { name: "Añadir excepción" }).click();
  await expect(appStatus(page)).toContainText("Día libre añadido.");
  const list = page.getByRole("list", { name: "Excepciones de turno" });
  await expect(list.getByRole("listitem")).toHaveCount(1);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await list.getByRole("button", { name: /Quitar/ }).click();
  await expect(appStatus(page)).toContainText("Excepción quitada.");
  await expect(page.getByText("No hay excepciones.")).toBeVisible();
});

test("CA-5: un técnico no entra en /technicians/[id]", async ({ page }) => {
  await login(page, "tecnico1@flow.local");
  await page.goto("/technicians/00000000-0000-4000-b000-000000000001");
  await expect(page).not.toHaveURL(/\/technicians\//);
  await expect(page.getByRole("heading", { name: /Turnos de/ })).toHaveCount(0);
});
