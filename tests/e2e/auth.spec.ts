import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { gotoWithSystemTheme, THEMES, passMfa, waitForHydration } from "./helpers";
import { resetRateLimits } from "./rate-limits";

/* Issue #11 — Autenticación (SPEC F-AUTH-1…3, RN-05). Usuarios de supabase/seed.sql (solo local). */

// Issue #99: contadores de RN-13 a cero antes del spec.
test.beforeAll(resetRateLimits);

const PASSWORD = "flow-dev-123";
const ADMIN = "admin@flow.local";
const TECH = "tecnico1@flow.local";
const GENERIC_ERROR = /incorrect/i;

async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await passMfa(page);
}

test("CA-1: sin sesión, las rutas privadas redirigen a /login", async ({ page }) => {
  for (const path of ["/", "/dashboard", "/my-orders"]) {
    await page.goto(path);
    await expect(page, `${path} sin sesión`).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeVisible();
  }
});

test("CA-2: cada rol llega a su área tras iniciar sesión", async ({ browser }) => {
  for (const [email, home, heading] of [
    [ADMIN, "/dashboard", "Panel"],
    [TECH, "/my-orders", null],
  ] as const) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await login(page, email);
    await expect(page, email).toHaveURL(new RegExp(`${home}$`));
    if (heading) await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    else await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await context.close();
  }
});

test("CA-3: credenciales incorrectas dan el mismo error, exista o no el email", async ({ page }) => {
  const messages: string[] = [];
  for (const email of [ADMIN, "no-existe@flow.local"]) {
    await login(page, email, "contrasena-erronea");
    const alert = page.getByRole("alert").filter({ hasText: GENERIC_ERROR });
    await expect(alert).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
    messages.push((await alert.innerText()).trim());
  }
  expect(messages[0]).toBe(messages[1]);
  expect(messages[0]).not.toMatch(/no existe|no registrado|not found|unknown/i);
});

/*
 * CA-4: hoy no existe ninguna Server Action exclusiva de admin (solo signIn/signOut),
 * así que se valida el guard de página en ambos sentidos. El contenido del área
 * ajena no debe llegar al HTML.
 */
test("CA-4: un rol no accede al área del otro", async ({ browser }) => {
  for (const [email, forbidden, home, leaked] of [
    [TECH, "/dashboard", "/my-orders", "Resumen de la operación"],
    [ADMIN, "/my-orders", "/dashboard", null],
  ] as const) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await login(page, email);
    await expect(page).toHaveURL(new RegExp(`${home}$`));

    await page.goto(forbidden);
    await expect(page, `${email} → ${forbidden}`).toHaveURL(new RegExp(`${home}$`));

    if (leaked) {
      const html = await (await context.request.get(forbidden, { maxRedirects: 0 })).text();
      expect(html, "contenido del área ajena en la respuesta").not.toContain(leaked);
    }
    await context.close();
  }
});

test("CA-5: cerrar sesión invalida la sesión y vuelve a /login", async ({ page, context, browser }) => {
  await login(page, TECH);
  await expect(page).toHaveURL(/\/my-orders$/);
  const cookiesBeforeSignOut = await context.cookies();

  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/login$/);
  const authCookies = (await context.cookies()).filter((c) => c.name.startsWith("sb-"));
  expect(authCookies, "cookies de sesión tras cerrar").toEqual([]);

  await page.goto("/my-orders");
  await expect(page).toHaveURL(/\/login$/);

  // Sentido estricto (decisión del Orchestrator): las cookies copiadas antes de cerrar ya no valen.
  const replay = await browser.newContext();
  await replay.addCookies(cookiesBeforeSignOut);
  const replayPage = await replay.newPage();
  await replayPage.goto("/my-orders");
  await expect(replayPage, "cookies anteriores al cierre").toHaveURL(/\/login$/);
  await replay.close();
});

/* §6.4 «Ver contraseña» (Issue #132). */
test("ver contraseña: oculta al empezar y tras un error; con teclado cambia icono y nombre, conserva lo escrito y no envía", async ({ page }) => {
  await page.goto("/login");
  await waitForHydration(page);
  let posts = 0;
  page.on("request", (request) => { if (request.method() === "POST") posts++; });
  const input = page.getByLabel("Contraseña");
  const show = page.getByRole("button", { name: "Ver contraseña", exact: true });
  const hide = page.getByRole("button", { name: "Ocultar contraseña", exact: true });

  await page.getByLabel("Email").fill("no-existe@flow.local");
  await input.fill("contrasena-erronea");
  await expect(input).toHaveAttribute("type", "password");
  const hiddenIcon = await show.locator("svg").innerHTML();
  await input.press("Tab");
  await expect(show).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(input).toHaveAttribute("type", "text");
  await expect(hide).toBeFocused();
  expect(await hide.locator("svg").innerHTML()).not.toBe(hiddenIcon);
  await page.keyboard.press("Space");
  await expect(input).toHaveAttribute("type", "password");
  await page.keyboard.press("Space");
  await expect(input).toHaveAttribute("type", "text");
  await expect(input).toHaveValue("contrasena-erronea");
  expect(posts, "el botón no envía el formulario").toBe(0);

  // Se envía con la contraseña a la vista: tras el error vuelve a estar oculta.
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page.getByRole("alert").filter({ hasText: GENERIC_ERROR })).toBeVisible();
  await expect(input).toHaveAttribute("type", "password");
  await expect(show).toBeVisible();
});

test("CA-6: /login sin violaciones de axe en claro y oscuro", async ({ page }) => {
  for (const theme of THEMES) {
    await gotoWithSystemTheme(page, "/login", theme);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
      `axe /login ${theme}`,
    ).toEqual([]);
  }
});
