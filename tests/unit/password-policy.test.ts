// Issue #109 · F-USR-2: contraseña temporal = política de Supabase Auth en producción
// (10–72 caracteres; minúscula, mayúscula, dígito y símbolo de los conjuntos ASCII de Supabase).
import { describe, expect, it } from "vitest";

import { userSchema } from "@/lib/validation/users";

const base = { full_name: "Ana", email: "ana@flow.local", role: "technician", phone: "", specialty: "" };
const check = (password: string) => userSchema.safeParse({ ...base, password });
const message = (password: string) => {
  const r = check(password);
  return r.success ? "" : r.error.issues.filter((i) => i.path[0] === "password").map((i) => i.message).join(" | ");
};

describe("política de contraseña temporal (F-USR-2, #109)", () => {
  it("acepta contraseñas que cumplen, incluidos los símbolos del conjunto de Supabase", () => {
    for (const p of ["Temporal-123", "Aa1!aaaaaa", `Aa1${"x".repeat(68)}~`, "Aa1\\aaaaaa", "Aa1`aaaaaa", 'Aa1"aaaaaa']) {
      expect(check(p).success, p).toBe(true);
    }
  });

  it("rechaza y dice qué falta", () => {
    expect(message("Aa1!aaaaa")).toMatch(/al menos 10 caracteres/); // 9
    expect(message("temporal-123")).toMatch(/una mayúscula/);
    expect(message("TEMPORAL-123")).toMatch(/una minúscula/);
    expect(message("Temporal-abc")).toMatch(/un número/);
    expect(message("Temporal123")).toMatch(/un símbolo/);
    expect(message("Temporal123")).not.toMatch(/mayúscula|minúscula|número|caracteres/);
  });

  it("«Contraseña1 x» se rechaza: ni la ñ ni el espacio cuentan como símbolo", () => {
    expect(message("Contraseña1 x")).toMatch(/un símbolo/);
  });

  it("más de 72 caracteres se rechaza", () => {
    expect(message(`Aa1!${"a".repeat(69)}`)).toMatch(/72 caracteres/);
  });
});
