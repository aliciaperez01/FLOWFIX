// Issue #87 · H-09: id no válido en el modal de detalle → not_found sin consultar.
import { describe, expect, it, vi } from "vitest";

const getWorkOrder = vi.fn();
vi.mock("@/lib/auth/session", () => ({ requireRole: async () => ({}) }));
vi.mock("@/lib/work-orders/queries", () => ({
  getWorkOrder,
  listWorkOrderHistory: vi.fn(),
  listWorkOrderOptions: vi.fn(),
}));

const { loadWorkOrderDetailAction } = await import("@/lib/work-orders/detail-action");

describe("Issue #87 · criterio 4: loadWorkOrderDetailAction con id no válido", () => {
  it("devuelve not_found sin consultar la BD", async () => {
    const res = await loadWorkOrderDetailAction("no-es-uuid");
    expect(res.status).toBe("not_found");
    expect(getWorkOrder).not.toHaveBeenCalled();
  });
});
