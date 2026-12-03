// Issue #32 · Planificación (ARCHITECTURE §6.4 «Planificación», §4 Europe/Madrid).
// Funciones puras de huecos y reparto; independientes de la zona del proceso
// (se fuerza TZ=UTC antes de cualquier cálculo de fechas).
process.env.TZ = "UTC";

import { describe, expect, it } from "vitest";

import { buildDayPlan, buildTechnicianPlan, buildWeekPlan, parseViewParam, type PlanningOrder } from "@/lib/planning/board";
import { freeSlots } from "@/lib/planning/slots";
import { parseDateParam, parseWeekParam, zonedLocalToIso } from "@/lib/work-orders/dates";

const at = (local: string) => zonedLocalToIso(local) as string; // hora de Madrid → ISO UTC
const o = (start: string | null, end: string | null = null) => ({
  scheduled_start: start ? at(start) : null,
  scheduled_end: end ? at(end) : null,
});
const asLocal = (slots: { start: string; end: string }[]) =>
  slots.map((s) => {
    const fmt = (iso: string) =>
      new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
    return `${fmt(s.start)}-${fmt(s.end)}`;
  });

// 2027-01-11 lunes (CET, UTC+1) · 2027-03-26 viernes (CET) · 2027-03-28 domingo cambio de hora · 2027-03-29 lunes (CEST, UTC+2)
const MON = "2027-01-11";

describe("Issue #32 · freeSlots (criterio 2)", () => {
  it("jornada vacía 8:00–18:00 Madrid, también tras el cambio de hora", () => {
    expect(freeSlots(MON, [])).toEqual([{ start: "2027-01-11T07:00:00.000Z", end: "2027-01-11T17:00:00.000Z" }]);
    expect(freeSlots("2027-03-26", [])[0].start).toBe("2027-03-26T07:00:00.000Z");
    expect(freeSlots("2027-03-29", [])).toEqual([{ start: "2027-03-29T06:00:00.000Z", end: "2027-03-29T16:00:00.000Z" }]);
  });

  it("[start, end), 1 h sin fin, solapes fundidos, hueco ≥ 1 h exacto y < 1 h descartado", () => {
    const slots = freeSlots(MON, [
      o(`${MON}T09:00`), // sin fin → 9–10; deja 8–9 (justo 1 h)
      o(`${MON}T11:00`, `${MON}T12:30`),
      o(`${MON}T12:00`, `${MON}T13:00`), // solapa → 11–13
      o(`${MON}T13:45`, `${MON}T15:00`), // deja 13:00–13:45 (< 1 h)
      o(null), // sin fecha: no cuenta
    ]);
    expect(asLocal(slots)).toEqual(["08:00-09:00", "10:00-11:00", "15:00-18:00"]);
  });

  it("recorta a la jornada y fin ≤ inicio cuenta como 1 h", () => {
    expect(asLocal(freeSlots(MON, [o(`${MON}T06:00`, `${MON}T09:00`), o(`${MON}T17:30`, `${MON}T21:00`)]))).toEqual([
      "09:00-17:30",
    ]);
    expect(asLocal(freeSlots(MON, [o(`${MON}T12:00`, `${MON}T11:00`)]))).toEqual(["08:00-12:00", "13:00-18:00"]);
    // Orden de la víspera hasta las 10:00 ocupa el inicio de la jornada.
    expect(asLocal(freeSlots(MON, [o("2027-01-10T20:00", `${MON}T10:00`)]))).toEqual(["10:00-18:00"]);
  });

  it("fin de semana (incluido el domingo del cambio de hora): sin huecos", () => {
    expect(freeSlots("2027-01-16", [])).toEqual([]);
    expect(freeSlots("2027-03-28", [])).toEqual([]);
  });
});

const T = { ana: { id: "t-ana", name: "Ana" }, beto: { id: "t-beto", name: "Beto" } };
let seq = 0;
const order = (start: string, technician: string | null, name: string | null = null, end: string | null = null): PlanningOrder =>
  ({
    id: `o${++seq}`,
    code: `OT-${seq}`,
    title: "t",
    priority: "medium",
    status: "pending",
    client_name: "C",
    technician_name: name,
    technician_id: technician,
    scheduled_start: at(start),
    scheduled_end: end ? at(end) : null,
  }) as PlanningOrder;

describe("Issue #32 · board (criterios 1, 2, 5)", () => {
  it("Día: filas activas por nombre, «Inactivo» y «Sin asignar» al final; huecos solo de activos; día por fecha de Madrid", () => {
    const orders = [
      order(`${MON}T09:00`, T.beto.id, "Beto", `${MON}T10:00`),
      order(`${MON}T10:00`, "t-old", "Zoe"), // técnico que ya no está activo
      order(`${MON}T11:00`, null),
      order("2027-01-12T00:30", T.ana.id, "Ana"), // 23:30Z del 11 → día 12 en Madrid
    ];
    const plan = buildDayPlan(MON, MON, [T.beto, T.ana], orders);
    expect(plan.rows.map((r) => [r.row.name, r.row.inactive])).toEqual([
      ["Ana", false],
      ["Beto", false],
      ["Zoe", true],
      ["Sin asignar", false],
    ]);
    const [ana, beto, zoe, none] = plan.rows;
    expect(ana.orders).toHaveLength(0);
    expect(asLocal(ana.slots)).toEqual(["08:00-18:00"]);
    expect(beto.orders.map((x) => x.id)).toEqual([orders[0].id]);
    expect(asLocal(beto.slots)).toEqual(["08:00-09:00", "10:00-18:00"]);
    expect(zoe.orders).toHaveLength(1);
    expect(zoe.slots).toEqual([]);
    expect(none.orders).toHaveLength(1);
    expect(none.slots).toEqual([]);
  });

  it("Técnico: lun–vie siempre, sábado solo con órdenes; sin huecos en fin de semana, «Sin asignar» ni inactivos", () => {
    const empty = buildTechnicianPlan(MON, MON, [T.ana], []);
    expect(empty.days.map((d) => d.date)).toEqual(["2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15"]);
    expect(empty.rows.map((r) => r.row.name)).toEqual(["Ana", "Sin asignar"]);
    expect(empty.rows[0].cells.every((c) => c.slots.length === 1)).toBe(true);

    const plan = buildTechnicianPlan(MON, MON, [T.ana], [
      order("2027-01-16T10:00", T.ana.id, "Ana"),
      order("2027-01-13T10:00", "t-old", "Zoe"),
      order("2027-01-13T12:00", null),
    ]);
    expect(plan.days.map((d) => d.date)).toContain("2027-01-16");
    expect(plan.days).toHaveLength(6);
    const ana = plan.rows.find((r) => r.row.name === "Ana")!;
    expect(ana.cells.find((c) => c.date === "2027-01-16")).toMatchObject({ slots: [] });
    expect(ana.cells.find((c) => c.date === "2027-01-16")!.orders).toHaveLength(1);
    const zoe = plan.rows.find((r) => r.row.name === "Zoe")!;
    expect(zoe.row.inactive).toBe(true);
    for (const row of [zoe, plan.rows.at(-1)!]) expect(row.cells.every((c) => c.slots.length === 0)).toBe(true);
    expect(plan.rows.at(-1)!.row.id).toBeNull();
  });
});

describe("Issue #32 · órdenes de varios días (criterio 7)", () => {
  // Lunes 15:00 → miércoles 11:00 (Madrid), asignada a Ana.
  const multi = () => order(`${MON}T15:00`, T.ana.id, "Ana", "2027-01-13T11:00");
  const span = (e: { dayStart: string | null; dayEnd: string | null }) =>
    asLocal([{ start: e.dayStart!, end: e.dayEnd! }])[0];

  it("Día: inicio hasta las 18:00, intermedio jornada entera sin huecos, final 8:00→fin y hueco después; «En proceso» en continuación", () => {
    const m = multi();
    const day = (date: string) => buildDayPlan(date, MON, [T.ana], [m]).rows[0];
    const mon = day(MON);
    expect(mon.orders).toHaveLength(1);
    expect(mon.orders[0].continued).toBe(false);
    expect(span(mon.orders[0])).toBe("15:00-18:00");
    expect(asLocal(mon.slots)).toEqual(["08:00-15:00"]);
    const tue = day("2027-01-12");
    expect(tue.orders[0].continued).toBe(true);
    expect(span(tue.orders[0])).toBe("08:00-18:00");
    expect(tue.slots).toEqual([]);
    const wed = day("2027-01-13");
    expect(wed.orders[0].continued).toBe(true);
    expect(span(wed.orders[0])).toBe("08:00-11:00");
    expect(asLocal(wed.slots)).toEqual(["11:00-18:00"]);
    expect(day("2027-01-14").orders).toHaveLength(0);
    // Termina a las 08:30 del último día: hueco 08:30–18:00. Termina a medianoche: no aparece el día siguiente.
    const early = order(`${MON}T15:00`, T.ana.id, "Ana", "2027-01-12T08:30");
    expect(asLocal(buildDayPlan("2027-01-12", MON, [T.ana], [early]).rows[0].slots)).toEqual(["08:30-18:00"]);
    const midnight = order(`${MON}T15:00`, T.ana.id, "Ana", "2027-01-12T00:00");
    expect(buildDayPlan("2027-01-12", MON, [T.ana], [midnight]).rows[0].orders).toHaveLength(0);
  });

  it("Semana y Técnico: la orden aparece en cada día que abarca, «En proceso» solo en los de continuación", () => {
    const m = multi();
    const week = buildWeekPlan(MON, MON, [m]);
    expect(week.days.map((d) => d.items.map((i) => i.continued))).toEqual([[false], [true], [true], [], []]);
    const tech = buildTechnicianPlan(MON, MON, [T.ana], [m]);
    expect(tech.days.map((d) => d.count)).toEqual([1, 1, 1, 0, 0]);
    const ana = tech.rows[0];
    expect(ana.cells.map((c) => c.orders.length)).toEqual([1, 1, 1, 0, 0]);
    expect(ana.cells[1].slots).toEqual([]);
    expect(asLocal(ana.cells[2].slots)).toEqual(["11:00-18:00"]);
    // Empieza la semana anterior (viernes) y continúa el lunes: en el lunes, como continuación.
    const prev = order("2027-01-08T10:00", null, null, `${MON}T12:00`);
    expect(buildWeekPlan(MON, MON, [prev]).days[0].items[0]).toMatchObject({ continued: true });
  });
});

describe("Issue #32 · parámetros (criterio 3)", () => {
  it("view por defecto Semana; date/week inválidos → hoy / semana actual", () => {
    expect(parseViewParam(undefined)).toBe("week");
    expect(parseViewParam("month")).toBe("week");
    expect(parseViewParam(["technician", "day"])).toBe("technician");
    expect(parseDateParam("2027-02-30", MON)).toBe(MON);
    expect(parseDateParam("hola", MON)).toBe(MON);
    expect(parseDateParam("2027-01-14", MON)).toBe("2027-01-14");
    expect(parseWeekParam("2027-13-01", "2027-01-14")).toBe(MON);
    expect(parseWeekParam("2027-01-16", MON)).toBe(MON);
  });
});
