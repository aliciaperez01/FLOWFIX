import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { OrdersByTypeCard } from "@/components/dashboard/orders-by-type-card";
import { WORK_ORDER_TYPES } from "@/types/work-order";

/*
 * Issue #53 · donut «Órdenes por tipo» (ARCHITECTURE §6.4). CA-3 (estado vacío) y CA-4
 * (leyenda con nombre, n.º y %, no solo color; texto alternativo). Datos: getOrdersByType
 * en tests/integration/dashboard.test.ts; maquetación en tests/e2e/dashboard.spec.ts.
 */
afterEach(cleanup);

const slices = (counts: Partial<Record<(typeof WORK_ORDER_TYPES)[number], number>>) =>
  WORK_ORDER_TYPES.map((type) => ({ type, count: counts[type] ?? 0 }));

describe("Issue #53 · OrdersByTypeCard", () => {
  it("CA-4: leyenda textual con nombre, número y porcentaje; SVG decorativo con alternativa textual", () => {
    const { container } = render(
      <OrdersByTypeCard data={{ range: "week", total: 4, slices: slices({ plumbing: 3, electrical: 1 }) }} />,
    );
    const card = screen.getByRole("article", { name: "Órdenes por tipo" });
    const items = within(screen.getByRole("list", { name: "Reparto por tipo" })).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringMatching(/Fontaner.*3 órdenes,.*75 %/),
      expect.stringMatching(/Electric.*1 orden,.*25 %/),
    ]);
    // Tipos con 0 no se listan.
    expect(items).toHaveLength(2);
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(within(card).getByText(/4 en total/).tagName).toBe("FIGCAPTION");
  });

  it("CA-3: sin órdenes en el periodo muestra estado vacío y no dibuja el donut", () => {
    const { container } = render(<OrdersByTypeCard data={{ range: "day", total: 0, slices: slices({}) }} />);
    expect(screen.getByText(/No hay órdenes/)).toBeTruthy();
    // #53 (ampliación): subtítulo del periodo Día sin «por día».
    expect(screen.getByText("esta semana, sin canceladas")).toBeTruthy();
    expect(screen.queryByText(/por día/)).toBeNull();
    expect(container.querySelector("svg")).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });
});
