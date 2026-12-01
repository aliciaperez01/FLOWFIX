import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

/* CA-1 (Issue #7): tokens de §6.2 y §6.3 en ambos temas; sin colores fuera de globals.css. */

const ROOT = process.cwd();
const CSS = readFileSync(join(ROOT, "src/app/globals.css"), "utf8");

function block(selectorStart: string | number): string {
  const i = typeof selectorStart === "number" ? selectorStart : CSS.indexOf(selectorStart);
  if (i < 0) return "";
  const open = CSS.indexOf("{", i);
  let depth = 0;
  for (let j = open; j < CSS.length; j++) {
    if (CSS[j] === "{") depth++;
    if (CSS[j] === "}" && --depth === 0) return CSS.slice(open + 1, j);
  }
  return "";
}

function tokens(body: string) {
  const out = new Map<string, string>();
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    out.set(m[1], m[2].trim().toLowerCase().replace(/\s+/g, " "));
  }
  return out;
}

const LIGHT = tokens(block(":root {"));
const DARK_ATTR = tokens(block(':root[data-theme="dark"]'));
// El primer @media (prefers-color-scheme: dark) es el de @custom-variant: se busca el de tokens.
const mediaStart = CSS.search(/@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{/);
const mediaBody = block(mediaStart);
const DARK_MEDIA = tokens(mediaBody);

/* docs/ARCHITECTURE.md §6.2 y §6.3 */
const SPEC: Record<string, [light: string, dark: string]> = {
  "--bg": ["#f4faff", "#1b2225"],
  "--surface": ["#f4faff", "#20282c"],
  "--panel": ["#ffffff", "#222b2f"],
  "--line": ["#dee7e7", "#33404a"],
  "--line-strong": ["#c9d4d6", "#44535c"],
  "--accent": ["#b7adcf", "#b7adcf"],
  "--struct": ["#4f646f", "#9db1bb"],
  "--text": ["#535657", "#dee7e7"],
  "--text-strong": ["#3f4244", "#f4faff"],
  "--muted": ["#4f646f", "#a7b6bc"],
  "--nav-bg": ["#4f646f", "#141a1d"],
  "--nav-fg": ["#f4faff", "#dee7e7"],
  "--neo-dark": ["rgb(79 100 111 / .16)", "rgb(0 0 0 / .5)"],
  "--neo-light": ["rgb(255 255 255 / .85)", "rgb(255 255 255 / .045)"],
  "--p-low": ["#2f8f5b", "#5cc28b"],
  "--p-med": ["#b08a12", "#e2bf45"],
  "--p-high": ["#d06a2b", "#f09358"],
  "--p-urgent": ["#c23b3b", "#ec6a6a"],
  "--ok-fg": ["#2e6b4e", "#86d3ac"],
  "--err-fg": ["#a23b3b", "#f09a9a"],
};

const resolve = (map: Map<string, string>, name: string) => {
  let v = map.get(name) ?? LIGHT.get(name);
  const ref = v?.match(/^var\((--[\w-]+)\)$/);
  if (ref) v = map.get(ref[1]) ?? LIGHT.get(ref[1]);
  return v;
};

describe("CA-1 · tokens de §6.2 y §6.3", () => {
  it("existen los tres bloques de tema (claro, data-theme oscuro y prefers-color-scheme oscuro)", () => {
    expect(LIGHT.size).toBeGreaterThan(0);
    expect(DARK_ATTR.size).toBeGreaterThan(0);
    expect(mediaBody).toMatch(/:root:not\(\[data-theme="light"\]\)/);
    expect(DARK_MEDIA.size).toBeGreaterThan(0);
  });

  for (const [name, [light, dark]] of Object.entries(SPEC)) {
    it(`${name}: claro ${light} · oscuro ${dark}`, () => {
      expect(LIGHT.get(name)).toBe(light);
      expect(DARK_ATTR.get(name)).toBe(dark);
      expect(DARK_MEDIA.get(name)).toBe(dark);
    });
  }

  it("ambas definiciones del tema oscuro son idénticas", () => {
    expect(Object.fromEntries(DARK_MEDIA)).toEqual(Object.fromEntries(DARK_ATTR));
  });

  it("todo token redefinido en oscuro existe en claro (ningún color solo en un tema)", () => {
    for (const k of DARK_ATTR.keys()) expect(LIGHT.has(k), k).toBe(true);
  });

  it("botón principal: pizarra con texto azul hielo; hover oscuro #5B7280", () => {
    expect(resolve(LIGHT, "--primary")).toBe("#4f646f");
    expect(resolve(LIGHT, "--primary-foreground")).toBe("#f4faff");
    expect(resolve(DARK_ATTR, "--primary")).toBe("#4f646f");
    expect(resolve(DARK_ATTR, "--primary-foreground")).toBe("#f4faff");
    expect(DARK_ATTR.get("--btn-primary-hover")).toBe("#5b7280");
  });

  it("vidrio por tema (fondo y borde)", () => {
    const values = [...LIGHT.values()];
    const dark = [...DARK_ATTR.values()];
    expect(values).toContain("rgb(244 250 255 / .72)");
    expect(values).toContain("rgb(255 255 255 / .6)");
    expect(dark).toContain("rgb(34 43 47 / .7)");
    expect(dark).toContain("rgb(255 255 255 / .09)");
  });

  it("radios, foco, desenfoque y transición", () => {
    expect(LIGHT.get("--radius-sm")).toBe("8px");
    expect(LIGHT.get("--radius-md")).toBe("12px");
    expect(LIGHT.get("--radius-lg")).toBe("20px");
    expect(CSS).toMatch(/0 0 0 2px var\(--bg\),\s*0 0 0 4px var\(--struct\)/);
    expect(CSS).toMatch(/blur\(16px\) saturate\(140%\)/);
    expect(CSS).toMatch(/180ms ease-out/);
  });

  it("los tokens se exponen a Tailwind con @theme", () => {
    expect(CSS).toMatch(/@theme/);
    for (const n of ["bg", "surface", "panel", "text", "struct", "accent", "p-low", "p-urgent"]) {
      expect(CSS).toMatch(new RegExp(`--color-${n}:\\s*var\\(--${n}\\)`));
    }
  });

  it("§6.5 reglas 6 y 7 presentes en el CSS", () => {
    expect(CSS).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    expect(CSS).toMatch(/@media \(prefers-reduced-transparency: reduce\)/);
    expect(CSS).toMatch(/@supports not \(\(backdrop-filter/);
  });
});

describe("CA-1 · sin códigos de color fuera de globals.css", () => {
  const COLOR = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(|\b(bg|text|border|outline|ring|fill|stroke|from|via|to|shadow|decoration|caret|accent)-(red|blue|green|yellow|gray|slate|zinc|neutral|stone|orange|amber|lime|emerald|teal|cyan|sky|indigo|violet|purple|fuchsia|pink|rose|white|black)\b/i;

  function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  }

  it("ningún archivo de src/ salvo globals.css contiene colores literales", () => {
    const offenders: string[] = [];
    for (const file of walk(join(ROOT, "src"))) {
      if (!/\.(tsx?|css|mjs|js)$/.test(file)) continue;
      if (file.endsWith(join("app", "globals.css"))) continue;
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (COLOR.test(line)) offenders.push(`${relative(ROOT, file)}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(offenders).toEqual([]);
  });
});
