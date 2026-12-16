import { expect, type Page } from "@playwright/test";

import { SEED_ADMIN_TOTP_SECRET, totp } from "../totp";

export type ThemeName = "light" | "dark";
export const THEMES: readonly ThemeName[] = ["light", "dark"];

/* Fondo de página por tema (docs/ARCHITECTURE.md §6.2, --bg). */
export const BG_RGB: Record<ThemeName, string> = {
  light: "rgb(244, 250, 255)",
  dark: "rgb(27, 34, 37)",
};

/* Tema por preferencia del sistema, sin elección guardada. */
export async function gotoWithSystemTheme(page: Page, path: string, theme: ThemeName) {
  await page.emulateMedia({ colorScheme: theme });
  await page.goto(path);
  await waitForHydration(page);
}

/* React hidrató cuando el interruptor de tema tiene su fibra asociada. */
export async function isHydrated(page: Page) {
  return page.evaluate(() => {
    const el = document.querySelector('[data-slot="theme-toggle"]') ?? document.querySelector("button");
    return !!el && Object.keys(el).some((k) => k.startsWith("__reactFiber") || k.startsWith("__reactProps"));
  });
}

export async function waitForHydration(page: Page) {
  await expect.poll(() => isHydrated(page), { message: "React no hidrató" }).toBe(true);
  await page.waitForLoadState("networkidle");
}

export async function bodyBg(page: Page) {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

/*
 * Contraste WCAG 2.1 del texto de un elemento contra su fondo efectivo:
 * compone los background-color semitransparentes de los ancestros y la
 * opacidad acumulada. Ignora gradientes (el fondo ambiental es ≤ 26 %).
 */
export async function measureContrast(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((el) => {
    type RGBA = [number, number, number, number];
    const ctx = document.createElement("canvas").getContext("2d")!;
    const parse = (c: string): RGBA => {
      // El canvas normaliza cualquier formato (rgb, color(srgb), oklab…) a RGBA.
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgb(0 0 0 / 0)";
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    };
    const over = (top: RGBA, bottom: RGBA): RGBA => {
      const a = top[3] + bottom[3] * (1 - top[3]);
      if (a === 0) return [0, 0, 0, 0];
      const ch = (i: number) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a;
      return [ch(0), ch(1), ch(2), a];
    };
    // Fondo: de la raíz hacia el elemento
    const chain: Element[] = [];
    for (let n: Element | null = el; n; n = n.parentElement) chain.unshift(n);
    let bg: RGBA = [255, 255, 255, 1];
    let opacity = 1;
    for (const n of chain) {
      const cs = getComputedStyle(n);
      opacity *= Number(cs.opacity);
      const layer = parse(cs.backgroundColor);
      bg = over(layer, bg);
    }
    const fgRaw = parse(getComputedStyle(el).color);
    const fg = over([fgRaw[0], fgRaw[1], fgRaw[2], fgRaw[3] * opacity], bg);
    const lum = (c: RGBA) => {
      const s = [c[0], c[1], c[2]].map((v) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
    };
    const l1 = lum(fg);
    const l2 = lum(bg);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    return {
      ratio: Math.round(ratio * 100) / 100,
      fg: fg.slice(0, 3).map(Math.round),
      bg: bg.slice(0, 3).map(Math.round),
      fontSize: getComputedStyle(el).fontSize,
      fontWeight: getComputedStyle(el).fontWeight,
    };
  });
}

/* Listas compactas (#48): fila = <li> de la lista con nombre; el texto principal es el botón que abre el modal. */
export function listRow(page: Page, list: string, text: string) {
  return page.getByRole("list", { name: list, exact: true }).getByRole("listitem").filter({ hasText: text });
}

/* Abre el modal de detalle de la fila (botón principal) y lo devuelve. */
export async function openRow(page: Page, list: string, text: string, title: string | RegExp = text) {
  await listRow(page, list, text).getByRole("button", { name: text }).first().click();
  const dialog = page.getByRole("dialog", { name: title });
  await expect(dialog).toBeVisible();
  return dialog;
}

/* Mensajes de estado de la app (role="status"), sin el indicador «Rendering…»
   que next dev añade desde Next 16.5 (<span role="status" data-indicator-status>). */
export function appStatus(page: Page) {
  return page.getByRole("status").and(page.locator(":not([data-indicator-status])"));
}

/*
 * Issue #101 · RN-14: tras «Iniciar sesión», completa el segundo factor si la app lo pide.
 * - /mfa/verify: código TOTP del secreto dado (por defecto, el del admin del seed).
 * - /mfa/setup: lee la clave que muestra la pantalla, activa el factor y la devuelve.
 * Si el login falla (se queda en /login con aviso) o no hay MFA (técnico, demo), no hace nada.
 */
export async function passMfa(page: Page, secret: string = SEED_ADMIN_TOTP_SECRET): Promise<string | null> {
  await Promise.race([
    page.waitForURL((u) => !u.pathname.startsWith("/login")),
    page.getByRole("alert").filter({ hasText: /\S/ }).first().waitFor(),
  ]).catch(() => {});
  const path = new URL(page.url()).pathname;
  if (path === "/mfa/verify") {
    await page.getByLabel("Código de 6 dígitos").fill(totp(secret));
    await page.getByRole("button", { name: "Verificar" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/mfa"));
    return secret;
  }
  if (path === "/mfa/setup") {
    const key = page.getByLabel("Clave para introducirla a mano");
    await expect(key).not.toHaveValue("");
    const own = await key.inputValue();
    await page.getByLabel("Código de 6 dígitos").fill(totp(own));
    await page.getByRole("button", { name: "Activar" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/mfa"));
    return own;
  }
  return null;
}
