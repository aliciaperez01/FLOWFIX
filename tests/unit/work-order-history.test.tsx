import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { WorkOrderHistory } from "@/components/work-orders/work-order-history";

/*
 * Issue #25 · criterio 5 (ARCHITECTURE §4): las fechas del historial se muestran en Europe/Madrid,
 * con independencia de la zona del proceso. 22:30 UTC del 1-jul (verano, +2) → 2/7/26 0:30;
 * 23:30 UTC del 1-ene (invierno, +1) → 2/1/27 0:30.
 */
afterEach(cleanup);

const base = {
  from_status: null,
  to_status: "pending" as const,
  technician_changed: false,
  from_technician: null,
  to_technician: null,
  author: "Ana Admin",
  note: null,
};

describe("Issue #25 · historial: fechas en Europe/Madrid", () => {
  it("formatea created_at en la zona de la aplicación (verano e invierno)", () => {
    render(
      <WorkOrderHistory
        entries={[
          { ...base, id: "a", created_at: "2026-07-01T22:30:00Z" },
          { ...base, id: "b", created_at: "2027-01-01T23:30:00Z" },
        ]}
      />,
    );
    const times = screen.getAllByRole("listitem").map((li) => li.querySelector("time")?.textContent);
    expect(times).toEqual(["2/7/26, 0:30", "2/1/27, 0:30"]);
  });
});
