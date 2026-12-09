import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { WorkOrderHistory } from "@/components/work-orders/work-order-history";
import { formatDate, formatDateTime } from "@/lib/work-orders/dates";

/*
 * Issue #25 · criterio 5 (ARCHITECTURE §4): las fechas del historial se muestran en Europe/Madrid,
 * con independencia de la zona del proceso. 22:30 UTC del 1-jul (verano, +2) → 02/07/2026 00:30;
 * 23:30 UTC del 1-ene (invierno, +1) → 02/01/2027 00:30. Issue #37 · criterio 1: `dd/mm/aaaa HH:mm`.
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
    expect(times).toEqual(["02/07/2026 00:30", "02/01/2027 00:30"]);
  });
});

describe("Issue #37 · criterio 1: utilidad única de fechas mostradas", () => {
  it("dd/mm/aaaa HH:mm y dd/mm/aaaa en Europe/Madrid; null sin fecha válida", () => {
    expect(formatDateTime("2026-12-03T15:07:00Z")).toBe("03/12/2026 16:07");
    expect(formatDate("2026-12-31T23:30:00Z")).toBe("01/01/2027");
    expect(formatDateTime(null)).toBeNull();
    expect(formatDateTime("no-es-fecha")).toBeNull();
  });
});
