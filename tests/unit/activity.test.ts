// Issue #35 · Registro de actividad (SPEC F-ACT-1): filtros de /activity y resumen de `details`.
import { describe, expect, it } from "vitest";

import { activityHref, ACTIVITY_PAGE_SIZE, parseActivityFilters } from "@/lib/activity/filters";
import { labelFromDetails, summarizeActivity } from "@/lib/activity/summary";

const ACTOR = "00000000-0000-4000-a000-000000000001";

describe("Issue #35 · filtros de /activity", () => {
  it("valores válidos se conservan; los no válidos vuelven al defecto; arrays toman el primero", () => {
    expect(ACTIVITY_PAGE_SIZE).toBe(10); // #48: listas compactas de 10 filas
    expect(parseActivityFilters({ type: "work_order", actor: ACTOR, from: "2031-03-10", to: "2031-03-11", page: "3" })).toEqual({
      type: "work_order", actor: ACTOR, from: "2031-03-10", to: "2031-03-11", page: 3,
    });
    expect(parseActivityFilters({ type: "secret", actor: "'; drop", from: "10/03/2031", to: "2031-13-40", page: "-1" })).toEqual({
      type: "all", actor: "all", from: "", to: "", page: 1,
    });
    expect(parseActivityFilters({ type: ["client", "profile"], page: ["abc"] })).toMatchObject({ type: "client", page: 1 });
    expect(parseActivityFilters({})).toEqual({ type: "all", actor: "all", from: "", to: "", page: 1 });
  });

  it("activityHref conserva los filtros activos y omite los valores por defecto", () => {
    const f = parseActivityFilters({ type: "client", actor: ACTOR, from: "2031-01-01", to: "2031-01-31" });
    expect(activityHref(f, 2)).toBe(`/activity?type=client&actor=${ACTOR}&from=2031-01-01&to=2031-01-31&page=2`);
    expect(activityHref(parseActivityFilters({}), 1)).toBe("/activity");
  });
});

describe("Issue #35 · resumen de details (lista blanca)", () => {
  const name = (id: string) => (id === "t1" ? "Tomás" : null);

  it("resume órdenes, perfiles y registros antiguos sin volcar el JSON", () => {
    expect(summarizeActivity("status_change", "work_order", { from: "assigned", to: "in_progress" }, name)).toBe("Asignada → En curso");
    expect(summarizeActivity("assign", "work_order", { from_technician_id: "t1", to_technician_id: "t2" }, name)).toBe("Reasignada de Tomás a técnico sin nombre");
    expect(summarizeActivity("update", "work_order", { title: "a", description: "secreta" }, name)).toBe("Cambios: título, descripción");
    expect(summarizeActivity("create", "profile", { role: "admin", email: "a@b.c" }, name)).toBe("Rol: Administrador");
    expect(summarizeActivity("update", "client", { is_active: true }, name)).toBe("Reactivación");
    expect(summarizeActivity("create", "client", { email: "x@y.z", token: "sk_1" }, name)).toBeNull();
    expect(summarizeActivity("create", "client", null, name)).toBeNull();
  });

  it("la etiqueta de respaldo solo usa code, name o full_name", () => {
    expect(labelFromDetails({ email: "x@y.z", code: "OT-1" })).toBe("OT-1");
    expect(labelFromDetails({ email: "x@y.z", password: "p" })).toBeNull();
    expect(labelFromDetails([1, 2])).toBeNull();
  });
});
