// Orden de las listas de órdenes (ARCHITECTURE §6.3).
import { describe, expect, it } from "vitest";

import { compareWorkOrders } from "@/lib/validation/work-orders";
import type { WorkOrderPriority, WorkOrderStatus } from "@/types/work-order";

const order = (
  code: string,
  status: WorkOrderStatus,
  scheduled_start: string | null,
  priority: WorkOrderPriority = "medium",
) => ({ code, status, scheduled_start, priority });

/* Se comprueba con la entrada en los dos sentidos: el resultado no depende del orden recibido. */
const expectOrder = (expected: ReturnType<typeof order>[]) => {
  const codes = expected.map((o) => o.code);
  expect([...expected].sort(compareWorkOrders).map((o) => o.code)).toEqual(codes);
  expect([...expected].reverse().sort(compareWorkOrders).map((o) => o.code)).toEqual(codes);
};

describe("compareWorkOrders", () => {
  it("abiertas antes que cerradas, aunque la cerrada sea urgente o la abierta no tenga fecha", () => {
    expectOrder([
      order("OT-7", "in_progress", "2026-12-01T08:00:00Z"),
      order("OT-6", "assigned", "2026-12-02T08:00:00Z"),
      order("OT-5", "pending", null),
      order("OT-2", "cancelled", "2026-12-04T08:00:00Z", "urgent"),
      order("OT-1", "completed", "2026-12-03T08:00:00Z", "urgent"),
    ]);
  });

  it("abiertas: urgentes primero, inicio ascendente y sin fecha al final de cada grupo", () => {
    expectOrder([
      order("OT-6", "pending", "2026-12-10T08:00:00Z", "urgent"),
      order("OT-5", "assigned", null, "urgent"),
      order("OT-4", "in_progress", "2026-12-01T08:00:00Z", "low"),
      order("OT-3", "assigned", "2026-12-02T08:00:00Z", "high"),
      order("OT-2", "pending", null, "high"),
    ]);
  });

  it("cerradas: inicio descendente, sin fecha al final y sin adelantar las urgentes", () => {
    expectOrder([
      order("OT-4", "completed", "2026-12-10T08:00:00Z", "low"),
      order("OT-3", "cancelled", "2026-12-05T08:00:00Z", "urgent"),
      order("OT-2", "completed", "2026-12-01T08:00:00Z"),
      order("OT-1", "cancelled", null, "urgent"),
    ]);
  });

  it("a igualdad, por código en los dos bloques (mismo instante con distinto formato y sin fecha)", () => {
    expectOrder([
      order("OT-1", "pending", "2026-12-10T09:00:00+01:00"),
      order("OT-2", "assigned", "2026-12-10T08:00:00Z"),
      order("OT-3", "pending", null),
      order("OT-4", "pending", null),
      order("OT-5", "completed", "2026-12-10T09:00:00+01:00"),
      order("OT-6", "cancelled", "2026-12-10T08:00:00Z"),
      order("OT-7", "completed", null),
      order("OT-8", "completed", null),
    ]);
  });
});
