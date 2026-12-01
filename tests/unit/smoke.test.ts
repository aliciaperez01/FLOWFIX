import { describe, expect, it } from "vitest";

describe("smoke: infraestructura de Vitest", () => {
  it("ejecuta tests en entorno jsdom", () => {
    expect(typeof window).toBe("object");
    expect(typeof document.createElement).toBe("function");
  });

  it("resuelve el alias @/ hacia la raíz del proyecto", async () => {
    const pkg = await import("@/package.json");
    expect(pkg.name).toBe("flow");
  });
});
