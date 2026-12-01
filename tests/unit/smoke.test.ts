import { describe, expect, it } from "vitest";

describe("smoke: infraestructura de Vitest", () => {
  it("ejecuta tests en entorno jsdom", () => {
    expect(typeof window).toBe("object");
    expect(typeof document.createElement).toBe("function");
  });

  it("resuelve el alias @/ hacia src/", async () => {
    const page = await import("@/app/page");
    expect(typeof page.default).toBe("function");
  });
});
