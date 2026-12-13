import { describe, expect, it } from "vitest";

import { formatMoney } from "@/lib/billing/money";

/* Issue #43 · importes con separador de miles también con 4 cifras (es-ES). */
describe("#43 · formato de importes", () => {
  it("agrupa los miles desde 4 cifras", () => {
    expect(formatMoney(238491)).toMatch(/^2\.384,91\s€$/);
    expect(formatMoney(1234567)).toMatch(/^12\.345,67\s€$/);
    expect(formatMoney(99900)).toMatch(/^999,00\s€$/);
  });
});
