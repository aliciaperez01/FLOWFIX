import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

import { createClientRow, signIn } from "../integration/helpers";
import { waitForHydration, passMfa } from "./helpers";

/*
 * Issue #68 (SPEC F-PRE-4): vista imprimible del presupuesto. Un test por criterio:
 * 1) importes iguales al modal, 2) impresión sin menú ni botones y negro sobre blanco
 * en ambos temas, 3) técnico fuera e id inexistente/no válido → 404.
 */

const PASSWORD = "flow-dev-123";

async function login(page: Page, email: string, home: RegExp) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
  await expect(page).toHaveURL(home);
}

/* Presupuesto con dos líneas e IVA distinto (12,34 € × 3 al 21 % + 50 € al 10 %). */
async function quoteWithLines(): Promise<string> {
  const admin = await signIn("admin@flow.local");
  const clientId = await createClientRow(admin);
  const svc = async (cents: number, vat: number) => {
    const { data, error } = await admin.rpc("create_service", {
      p_name: `E2E PDF ${randomUUID().slice(0, 8)}`, p_description: null, p_unit_price_cents: cents, p_vat_rate: vat,
    });
    expect(error).toBeNull();
    return data as string;
  };
  const [a, b] = [await svc(1234, 21), await svc(5000, 10)];
  const { data, error } = await admin.rpc("save_quote", {
    p_id: null, p_client_id: clientId, p_notes: null,
    p_lines: [{ service_id: a, quantity: 3 }, { service_id: b, quantity: 1 }],
  });
  expect(error).toBeNull();
  return (data as { id: string }[])[0].id;
}

/* Base, IVA y total en el orden del TotalsList. */
async function totals(scope: ReturnType<Page["locator"]>) {
  const dl = scope.locator("dl", { has: scope.page().getByText("Base imponible") }).last();
  return (await dl.locator("dd").allInnerTexts()).map((t) => t.replace(/\s/g, " ")); // Intl usa espacio duro
}

test("criterio 1: base, IVA y total de la vista imprimible = los del modal; el modal enlaza a la vista", async ({ page }) => {
  const id = await quoteWithLines();
  await login(page, "admin@flow.local", /\/dashboard$/);

  await page.goto(`/activity/quotes?quote=${id}`);
  await waitForHydration(page);
  const modal = page.getByRole("dialog", { name: /^PRE-\d+ · / });
  await expect(modal).toBeVisible();
  const modalTotals = await totals(modal);
  const code = (await modal.getByRole("heading").first().innerText()).split(" · ")[0];
  await expect(modal.getByRole("link", { name: /^Exportar PDF/ })).toHaveAttribute("href", `/activity/quotes/${id}/print`);

  await page.goto(`/activity/quotes/${id}/print`);
  await waitForHydration(page);
  const sheet = page.locator("[data-print-sheet]");
  await expect(sheet.getByRole("heading", { level: 1, name: code })).toBeVisible();
  for (const label of ["Cliente", "Fecha", "Estado"]) await expect(sheet.getByText(label, { exact: true })).toBeVisible();
  await expect(sheet.getByText("Borrador")).toBeVisible();
  await expect(page.getByRole("button", { name: "Exportar PDF" })).toBeVisible();
  const printTotals = await totals(sheet);
  expect(printTotals).toEqual(modalTotals);
  // 37,02 + 50,00 = 87,02 base; 7,77 + 5,00 = 12,77 IVA; 99,79 total
  expect(printTotals).toEqual(["87,02 €", "12,77 €", "99,79 €"]);
});

for (const scheme of ["light", "dark"] as const) {
  test(`criterio 2 (${scheme}): al imprimir no hay menú ni botones y el texto es negro sobre blanco`, async ({ page }) => {
    const id = await quoteWithLines();
    await login(page, "admin@flow.local", /\/dashboard$/);
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(`/activity/quotes/${id}/print`);
    await waitForHydration(page);
    await page.emulateMedia({ media: "print", colorScheme: scheme });

    await expect(page.locator(".flow-side")).toBeHidden();
    // Solo controles que ocupan espacio: el enlace sr-only «Saltar al contenido» va recortado (clip-path: inset(50%)) y no se ve.
    const visibles = await page.locator("nav, button, a").evaluateAll((els) =>
      els.filter((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.clipPath !== "inset(50%)"; }).map((e) => e.textContent?.trim()),
    );
    expect(visibles).toEqual([]);

    const colors = await page.locator("[data-print-sheet]").evaluate((sheet) => {
      const bad: string[] = [];
      const opaqueBg = (el: Element | null): string => {
        for (let e = el; e; e = e.parentElement) {
          const bg = getComputedStyle(e).backgroundColor;
          if (bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") return bg;
        }
        return "rgb(255, 255, 255)";
      };
      for (const el of [sheet, ...sheet.querySelectorAll("*")]) {
        // Solo elementos que pintan texto propio (nodos de texto directos).
        if (![...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())) continue;
        const s = getComputedStyle(el);
        if (s.color !== "rgb(0, 0, 0)") bad.push(`${el.tagName} color ${s.color}`);
        const bg = opaqueBg(el);
        if (bg !== "rgb(255, 255, 255)") bad.push(`${el.tagName} fondo ${bg}`);
        if (Number(s.opacity) < 1) bad.push(`${el.tagName} opacidad ${s.opacity}`);
      }
      return bad;
    });
    expect(colors).toEqual([]);
  });
}

test("criterio 3: el técnico no accede; id inexistente o no válido → 404", async ({ page, browser }) => {
  const id = await quoteWithLines();

  await login(page, "tecnico1@flow.local", /\/my-orders$/);
  await page.goto(`/activity/quotes/${id}/print`);
  await expect(page).toHaveURL(/\/my-orders$/);
  await expect(page.getByText(/PRE-\d+/)).toHaveCount(0);
  await expect(page.getByText("€")).toHaveCount(0);

  const ctx = await browser.newContext();
  const admin = await ctx.newPage();
  await login(admin, "admin@flow.local", /\/dashboard$/);
  for (const bad of [randomUUID(), "no-es-un-uuid"]) {
    await admin.goto(`/activity/quotes/${bad}/print`);
    await expect(admin.getByRole("heading", { level: 1, name: "Página no encontrada" })).toBeVisible();
    await expect(admin.locator("[data-print-sheet]")).toHaveCount(0);
  }
  await ctx.close();
});
