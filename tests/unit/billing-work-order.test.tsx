// Issue #49 ronda 2 · F-OT-7 (servicios e importe de la orden) y editor de líneas compartido.
// Criterio 1: sección del detalle editable/solo lectura y enlace al presupuesto.
// Criterio 3: error en la línea concreta («Elige un servicio», «Cantidad mayor que 0»).
// Datos y permisos reales: tests/integration/billing-actions.test.ts.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/billing/actions", () => ({ setWorkOrderLinesAction: vi.fn() }));

const { WorkOrderBillingSection } = await import("@/components/billing/work-order-billing");
const { LinesEditor, editorLinesFrom } = await import("@/components/billing/lines-editor");
type EditorLine = import("@/components/billing/lines-editor").EditorLine;

afterEach(cleanup);

const SVC = {
  id: "00000000-0000-4000-e000-0000000000a1",
  name: "Revisión caldera",
  description: null,
  unit_price_cents: 5000,
  vat_rate: 21,
  is_active: true,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
} as never;
const LINE = {
  id: "00000000-0000-4000-e000-0000000000b1",
  service_id: "00000000-0000-4000-e000-0000000000a1",
  description: "Revisión caldera",
  quantity: 2,
  unit_price_cents: 5000,
  vat_rate: 21,
  position: 1,
};
const billing = {
  lines: [LINE],
  amounts: { base_cents: 10000, vat_cents: 2100, total_cents: 12100 },
  quote: { id: "00000000-0000-4000-e000-0000000000c1", code: "PRE-000007" },
};
const order = (status: string) => ({ id: "00000000-0000-4000-e000-0000000000d1", code: "OT-000123", status, client_id: "cli-1" });

describe("#49 · Servicios e importe en el detalle de la orden (criterio 1)", () => {
  it("líneas, base/IVA/total y enlace al presupuesto; editable salvo completed/cancelled", () => {
    for (const status of ["pending", "assigned", "in_progress", "completed", "cancelled"]) {
      render(<WorkOrderBillingSection order={order(status)} billing={billing} services={[SVC]} />);
      const section = screen.getByRole("region", { name: "Servicios e importe" });
      expect(within(section).getByRole("table", { name: "Servicios de la orden OT-000123" })).toBeTruthy();
      expect(within(section).getAllByText("Revisión caldera").length).toBeGreaterThan(0);
      for (const label of ["Base imponible", "IVA", "Total"]) expect(within(section).getAllByText(label).length).toBeGreaterThan(0);
      expect(section.textContent).toContain("121,00");
      expect(section.textContent).toContain("21,00");
      expect(within(section).getByRole("link", { name: "PRE-000007" }).getAttribute("href")).toContain("/activity/quotes");
      const edit = within(section).queryByRole("button", { name: /Editar servicios/ });
      const closed = status === "completed" || status === "cancelled";
      expect(Boolean(edit), status).toBe(!closed);
      if (closed) expect(section.textContent).toMatch(/ya no se pueden\s+cambiar/);
      cleanup();
    }
  });
});

describe("#49 · editor de líneas (criterio 3)", () => {
  it("marca el error en la línea concreta: servicio vacío y cantidad ≤ 0", () => {
    function Harness() {
      const [lines, setLines] = useState<EditorLine[]>(() => [
        ...editorLinesFrom([LINE]),
        { key: "bad-1", service_id: "", quantity: "1" },
        { key: "bad-2", service_id: LINE.service_id, quantity: "0" },
      ]);
      return <LinesEditor uid="t" lines={lines} setLines={setLines} services={[SVC]} showErrors emptyText="Sin líneas" />;
    }
    render(<Harness />);
    const svc = (n: number) => screen.getByLabelText(`Servicio de la línea ${n}`);
    const qty = (n: number) => screen.getByLabelText(`Cantidad de la línea ${n}`);
    const describedText = (el: HTMLElement) =>
      (el.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean).map((id) => document.getElementById(id)?.textContent).join(" ");

    // Línea 1 válida: sin errores.
    expect(svc(1).getAttribute("aria-invalid")).toBeNull();
    expect(qty(1).getAttribute("aria-invalid")).toBeNull();
    // Línea 2: solo el servicio.
    expect(svc(2).getAttribute("aria-invalid")).toBe("true");
    expect(describedText(svc(2))).toBe("Elige un servicio");
    expect(qty(2).getAttribute("aria-invalid")).toBeNull();
    // Línea 3: solo la cantidad.
    expect(qty(3).getAttribute("aria-invalid")).toBe("true");
    expect(describedText(qty(3))).toBe("Cantidad mayor que 0");
    expect(svc(3).getAttribute("aria-invalid")).toBeNull();
    // Al corregir la cantidad, el error desaparece de esa línea.
    fireEvent.change(qty(3), { target: { value: "1,5" } });
    expect(qty(3).getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryByText("Cantidad mayor que 0")).toBeNull();
  });
});
