import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { enrollTotp, serviceClient, signIn } from "../integration/helpers";
import { totp, wrongTotp } from "../totp";
import { resetRateLimits } from "./rate-limits";

/*
 * Issue #101 · RN-14 doble factor de administradores (ARCHITECTURE §5.3). Cada test usa un admin
 * propio creado con service_role. El técnico sin MFA (CA-5) lo cubre auth.spec CA-2.
 */
test.beforeAll(resetRateLimits);

const PASSWORD = "mfa-e2e-123";
const ADMIN_PAGES = ["/dashboard", "/clients", "/work-orders", "/users", "/planning", "/activity"];

async function createAdmin() {
  const email = `test-e2e-mfa-${randomUUID()}@flow.local`;
  const svc = serviceClient();
  const { data, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error || !data.user) throw new Error(`crear usuario: ${error?.message}`);
  const { error: pErr } = await svc.from("profiles").insert({ id: data.user.id, full_name: "Admin MFA e2e", role: "admin" });
  if (pErr) throw new Error(`crear perfil: ${pErr.message}`);
  return email;
}

async function passwordLogin(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
}

/* Envía el código y espera la respuesta de la Server Action (cada intento se procesa antes del siguiente). */
async function submitCode(page: Page) {
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname.startsWith("/mfa")),
    page.getByRole("button", { name: "Verificar" }).click(),
  ]);
}

async function expectGated(page: Page, mfaPath: string) {
  for (const path of [...ADMIN_PAGES, mfaPath === "/mfa/setup" ? "/mfa/verify" : "/mfa/setup"]) {
    await page.goto(path);
    await expect(page, `${path} en aal1`).toHaveURL(new RegExp(`${mfaPath}$`));
  }
  await expect(page.getByRole("complementary", { name: "Menú lateral" })).toHaveCount(0);
}

test("CA-1: admin sin factor solo puede activarlo; tras activarlo entra en el panel", async ({ page }) => {
  const email = await createAdmin();
  await passwordLogin(page, email);
  await expect(page).toHaveURL(/\/mfa\/setup$/);
  await expectGated(page, "/mfa/setup");

  // QR servido como imagen (data URL), nunca como marcado inyectado.
  const qr = page.getByRole("img", { name: /Código QR/ });
  await expect(qr).toHaveAttribute("src", /^data:image\/svg\+xml;base64,/);

  // Factor manipulado: el servidor no lo acepta.
  const secret = await page.getByLabel("Clave para introducirla a mano").inputValue();
  await page.locator('input[name="factorId"]').evaluate((el, v) => ((el as HTMLInputElement).value = v), randomUUID());
  await page.getByLabel("Código de 6 dígitos").fill(totp(secret));
  await page.getByRole("button", { name: "Activar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "caducado" })).toBeVisible();
  await expect(page).toHaveURL(/\/mfa\/setup$/);

  // Activación real (la página creó un factor nuevo al recargar tras el error).
  await page.goto("/mfa/setup");
  const fresh = await page.getByLabel("Clave para introducirla a mano").inputValue();
  await page.getByLabel("Código de 6 dígitos").fill(totp(fresh));
  await page.getByRole("button", { name: "Activar" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1, name: "Panel" })).toBeVisible();
});

test("CA-2: con factor se pide el código; uno erróneo no entra y el 6.º fallo se bloquea", async ({ page }) => {
  const email = await createAdmin();
  const setup = await signIn(email, PASSWORD, { aal1: true });
  const secret = await enrollTotp(setup);
  await setup.auth.signOut({ scope: "local" });

  await passwordLogin(page, email);
  await expect(page).toHaveURL(/\/mfa\/verify$/);
  await expectGated(page, "/mfa/verify");

  await page.goto("/mfa/verify");
  for (let i = 1; i <= 5; i++) {
    await page.getByLabel("Código de 6 dígitos").fill(wrongTotp(secret));
    await submitCode(page);
    await expect(page.getByRole("alert").filter({ hasText: "no es válido" }), `fallo ${i}`).toBeVisible();
    await expect(page).toHaveURL(/\/mfa\/verify$/);
  }
  await page.getByLabel("Código de 6 dígitos").fill(wrongTotp(secret));
  await submitCode(page);
  await expect(page.getByRole("alert").filter({ hasText: "Demasiados intentos" })).toBeVisible();
  // Bloqueado: ni siquiera el código correcto entra mientras dura la ventana.
  await page.getByLabel("Código de 6 dígitos").fill(totp(secret));
  await submitCode(page);
  await expect(page.getByRole("alert").filter({ hasText: "Demasiados intentos" })).toBeVisible();
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/mfa\/verify$/);

  // Pasada la ventana (contador a cero), el código correcto entra.
  await resetRateLimits();
  await page.goto("/mfa/verify");
  await page.getByLabel("Código de 6 dígitos").fill(totp(secret));
  await submitCode(page);
  await expect(page).toHaveURL(/\/dashboard$/);
});
