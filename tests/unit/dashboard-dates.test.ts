// Issue #31 · Utilidades de semana (ARCHITECTURE §4: Europe/Madrid, semana desde el lunes).
// Independientes de la zona del proceso: se validan con TZ=UTC y con la local.
import { describe, expect, it } from "vitest";

import { groupByWeekDay, parseWeekParam, startOfWeekKey, zonedDateKey } from "@/lib/work-orders/dates";

describe("Issue #31 · semana en Europe/Madrid", () => {
  it("lunes de la semana y ?week= inválido → semana actual", () => {
    expect(startOfWeekKey("2026-12-06")).toBe("2026-11-30"); // domingo → lunes anterior
    expect(startOfWeekKey("2026-11-30")).toBe("2026-11-30");
    expect(parseWeekParam("2026-12-10", "2026-12-03")).toBe("2026-12-07");
    for (const bad of [undefined, "", "2026-02-30", "hola", "2026-1-5", "1900-01-01", ["x"]]) {
      expect(parseWeekParam(bad, "2026-12-03"), String(bad)).toBe("2026-11-30");
    }
  });

  it("agrupa por día Madrid (límites de medianoche, DST), lun–vie siempre y sáb/dom solo con órdenes", () => {
    // 23:30Z del domingo 29-nov = lunes 00:30 en Madrid (UTC+1).
    expect(zonedDateKey("2026-11-29T23:30:00Z")).toBe("2026-11-30");
    // Verano (UTC+2): 22:30Z del domingo 28-jun = lunes 29-jun 00:30.
    expect(zonedDateKey("2026-06-28T22:30:00Z")).toBe("2026-06-29");

    const items = [
      { id: "lun", at: "2026-11-29T23:30:00Z" },
      { id: "dom", at: "2026-12-06T12:00:00Z" },
      { id: "fuera", at: "2026-12-06T23:30:00Z" }, // lunes siguiente en Madrid
      { id: "sin", at: null },
    ];
    const cols = groupByWeekDay("2026-11-30", "2026-12-03", items, (i) => i.at);
    expect(cols.map((c) => c.date)).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-06",
    ]);
    expect(cols[0].items.map((i) => i.id)).toEqual(["lun"]);
    expect(cols[5].items.map((i) => i.id)).toEqual(["dom"]);
    expect(cols.filter((c) => c.isToday).map((c) => c.date)).toEqual(["2026-12-03"]);
    expect(groupByWeekDay("2026-11-30", "2026-12-03", [], () => null)).toHaveLength(5);
  });
});
