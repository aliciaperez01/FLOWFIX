import { describe, expect, it } from "vitest";
import { randomPassword } from "../../scripts/demo-shared.mjs";

const SYMBOLS = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";

describe("randomPassword (política de Supabase Auth)", () => {
  it("10 000 contraseñas: 4 clases, longitud >= 10 y sin repetidas", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 10_000; i++) {
      const p: string = randomPassword();
      expect(p.length).toBeGreaterThanOrEqual(10);
      expect(p).toMatch(/[a-z]/);
      expect(p).toMatch(/[A-Z]/);
      expect(p).toMatch(/[0-9]/);
      expect([...p].some((c) => SYMBOLS.includes(c))).toBe(true);
      seen.add(p);
    }
    expect(seen.size).toBe(10_000);
  });
});
