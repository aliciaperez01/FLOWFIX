// Issue #122 · Bloques del panel del técnico (ARCHITECTURE §6.4, SPEC F-OT-4).
process.env.TZ = "America/New_York"; // el agrupado no depende de la zona del servidor

import { describe, expect, it } from "vitest";

import { groupMyOrders } from "@/lib/work-orders/my-orders-groups";
import type { WorkOrderStatus } from "@/types/work-order";

const order = (id: string, scheduled_start: string | null, status: WorkOrderStatus = "assigned") => ({
  id,
  status,
  scheduled_start,
});
const ids = (orders: { id: string }[]) => orders.map((o) => o.id);

describe("groupMyOrders", () => {
  it("reparte por estado y día de Madrid: en curso, hoy por hora, atrasadas, próximos días y «Sin fecha» al final", () => {
    const groups = groupMyOrders(
      [
        order("sin-fecha", null),
        order("hoy-tarde", "2026-12-18T17:00:00Z"),
        order("pasado-mañana", "2026-12-20T08:00:00Z"),
        order("curso-ayer", "2026-12-17T08:00:00Z", "in_progress"),
        order("curso-sin-fecha", null, "in_progress"),
        order("atrasada", "2026-12-17T22:59:00Z"), // 23:59 del 17 en Madrid
        order("mañana-b", "2026-12-19T10:00:00Z"),
        order("mañana-a", "2026-12-18T23:00:00Z"), // 00:00 del 19 en Madrid
        order("hoy-primera", "2026-12-17T23:00:00Z"), // 00:00 del 18 en Madrid
        order("completada", "2026-12-18T08:00:00Z", "completed"),
      ],
      "2026-12-18",
    );

    expect(ids(groups.inProgress)).toEqual(["curso-ayer", "curso-sin-fecha"]);
    expect(ids(groups.today)).toEqual(["hoy-primera", "hoy-tarde"]);
    expect(ids(groups.overdue)).toEqual(["atrasada"]);
    // Dentro de cada día se conserva el orden recibido (urgentes primero).
    expect(groups.upcoming.map((day) => [day.date, ids(day.orders)])).toEqual([
      ["2026-12-19", ["mañana-b", "mañana-a"]],
      ["2026-12-20", ["pasado-mañana"]],
      [null, ["sin-fecha"]],
    ]);
  });

  it("cambia de día a medianoche de Madrid también en horario de verano", () => {
    const groups = groupMyOrders(
      [order("ayer", "2026-07-14T21:59:00Z"), order("hoy", "2026-07-14T22:00:00Z")],
      "2026-07-15",
    );
    expect([ids(groups.overdue), ids(groups.today)]).toEqual([["ayer"], ["hoy"]]);
  });
});
