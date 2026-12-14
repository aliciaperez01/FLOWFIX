// Issue #66 · Recargo de fin de semana (SPEC F-PRE-5, RN-10; DATABASE §3).
// Criterio 1 (TS): sábado/domingo en Europe/Madrid, también cerca de medianoche UTC; redondeo round().
// Criterio 3 (vista): línea «Recargo fin de semana (25 %)» y total con recargo en «Servicios e importe».
// Paridad con la BD y RN-07: tests/integration/weekend-surcharge.test.ts.
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/billing/actions", () => ({ setWorkOrderLinesAction: vi.fn() }));

const { isWeekendOrder, orderAmounts, WEEKEND_SURCHARGE_RATE } = await import("@/lib/billing/money");
const { WorkOrderBillingSection } = await import("@/components/billing/work-order-billing");

afterEach(cleanup);

describe("#66 · cálculo del recargo (criterio 1)", () => {
  it("solo sábado/domingo Madrid (fronteras UTC e invierno/verano) y round(base×25/100), round(iva×25/100)", () => {
    expect(WEEKEND_SURCHARGE_RATE).toBe(25);
    const cases: [string | null, boolean][] = [
      ["2026-12-11T22:59:59Z", false], // viernes 23:59:59 Madrid
      ["2026-12-11T23:30:00Z", true], // viernes UTC = sábado 00:30 Madrid
      ["2026-12-13T22:59:59Z", true], // domingo 23:59:59 Madrid
      ["2026-12-13T23:30:00Z", false], // domingo UTC = lunes 00:30 Madrid
      ["2026-07-10T22:30:00Z", true], // verano (UTC+2): viernes UTC = sábado 00:30
      ["2026-07-12T22:30:00Z", false], // verano: domingo UTC = lunes 00:30
      ["2026-12-16T10:00:00Z", false], // miércoles
      [null, false],
    ];
    for (const [iso, weekend] of cases) expect(isWeekendOrder(iso), String(iso)).toBe(weekend);

    // 2 × 50,00 € al 21 %: base 10000, IVA 2100 → recargo 2500 + 525.
    const lines = [{ quantity: 2, unit_price_cents: 5000, vat_rate: 21 }];
    const sat = orderAmounts(lines, "2026-12-12T10:00:00Z");
    expect(sat.surcharge).toEqual({ base_cents: 2500, vat_cents: 525, total_cents: 3025 });
    expect(sat.total).toEqual({ base_cents: 12500, vat_cents: 2625, total_cents: 15125 });
    expect(orderAmounts(lines, "2026-12-16T10:00:00Z")).toEqual({ lines: sat.lines, surcharge: null, total: sat.lines });

    // Mitades lejos del cero (round de PostgreSQL): base 2 → 0,5 → 1; base 6 → 1,5 → 2; IVA 0 → 0.
    expect(orderAmounts([{ quantity: 1, unit_price_cents: 2, vat_rate: 0 }], "2026-12-12T10:00:00Z").surcharge).toEqual({ base_cents: 1, vat_cents: 0, total_cents: 1 });
    expect(orderAmounts([{ quantity: 1, unit_price_cents: 6, vat_rate: 0 }], "2026-12-13T10:00:00Z").surcharge?.base_cents).toBe(2);
  });
});

describe("#66 · línea del recargo en el detalle de la orden (criterio 3)", () => {
  const billing = {
    lines: [{ id: "00000000-0000-4000-e000-0000000000b1", service_id: "00000000-0000-4000-e000-0000000000a1", description: "Revisión caldera", quantity: 2, unit_price_cents: 5000, vat_rate: 21, position: 1 }],
    amounts: { base_cents: 10000, vat_cents: 2100, total_cents: 12100 },
    quote: null,
  };
  const order = (scheduled_start: string) => ({ id: "00000000-0000-4000-e000-0000000000d1", code: "OT-000123", status: "completed", client_id: "cli-1", scheduled_start });

  it("sábado: línea «Recargo fin de semana (25 %)» y total 151,25 €; laborable: sin línea y total 121,00 €", () => {
    render(<WorkOrderBillingSection order={order("2026-12-11T23:30:00Z")} billing={billing} services={[]} />);
    let section = screen.getByRole("region", { name: "Servicios e importe" });
    const table = within(section).getByRole("table", { name: "Servicios de la orden OT-000123" });
    const row = within(table).getByRole("rowheader", { name: /Recargo fin de semana \(25\s%\)/ }).closest("tr")!;
    expect(row.textContent).toMatch(/25,00/);
    expect(row.textContent).toMatch(/5,25/);
    expect(section.textContent).toMatch(/151,25/);
    expect(section.textContent).not.toMatch(/121,00/);
    cleanup();

    render(<WorkOrderBillingSection order={order("2026-12-13T23:30:00Z")} billing={billing} services={[]} />);
    section = screen.getByRole("region", { name: "Servicios e importe" });
    expect(section.textContent).not.toMatch(/Recargo fin de semana/);
    expect(section.textContent).toMatch(/121,00/);
  });
});
