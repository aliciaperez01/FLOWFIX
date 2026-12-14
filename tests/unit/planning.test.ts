// Issue #32 · Planificación (ARCHITECTURE §6.4 «Planificación», §4 Europe/Madrid).
// Desde #65 (SPEC F-PLAN-3): huecos = turno real del técnico (mañana 07–15, tarde 14–22) menos
// sus órdenes; sin turno, sin huecos; 7 días siempre; estado Trabajando/Disponible/Descanso.
// Funciones puras, independientes de la zona del proceso (TZ=UTC antes de calcular fechas).
process.env.TZ = "UTC";

import { describe, expect, it } from "vitest";

import { filterRows } from "@/components/planning/day-plan";
import {
  buildDayPlan,
  buildTechnicianPlan,
  buildWeekPlan,
  parseStateParam,
  parseViewParam,
  type PlanningOrder,
  type PlanningTechnician,
} from "@/lib/planning/board";
import { freeSlots } from "@/lib/planning/slots";
import type { WeekShift } from "@/lib/shifts/shifts";
import { parseDateParam, parseWeekParam, zonedLocalToIso } from "@/lib/work-orders/dates";

const at = (local: string) => zonedLocalToIso(local) as string; // hora de Madrid → ISO UTC
const ms = (local: string) => new Date(at(local)).getTime();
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

// 2027-01-11 lunes (CET, UTC+1) · 2027-03-28 domingo cambio de hora · 2027-03-29 lunes (CEST, UTC+2)
const MON = "2027-01-11";
const SAT = "2027-01-16";

describe("Issue #32/#65 · freeSlots dentro del turno (criterio 2)", () => {
  it("turno vacío mañana 07–15 / tarde 14–22 Madrid, también con el cambio de hora; sin turno, sin huecos", () => {
    expect(freeSlots(MON, [], "morning")).toEqual([{ start: "2027-01-11T06:00:00.000Z", end: "2027-01-11T14:00:00.000Z" }]);
    expect(freeSlots("2027-03-29", [], "morning")).toEqual([{ start: "2027-03-29T05:00:00.000Z", end: "2027-03-29T13:00:00.000Z" }]);
    expect(freeSlots("2027-03-28", [], "afternoon")).toEqual([{ start: "2027-03-28T12:00:00.000Z", end: "2027-03-28T20:00:00.000Z" }]);
    expect(freeSlots(MON, [], null)).toEqual([]);
    expect(freeSlots(SAT, [])).toEqual([]);
  });

  it("[start, end), 1 h sin fin, solapes fundidos, hueco ≥ 1 h exacto y < 1 h descartado", () => {
    const slots = freeSlots(MON, [
      o(`${MON}T08:00`), // sin fin → 8–9; deja 7–8 (justo 1 h)
      o(`${MON}T10:00`, `${MON}T11:30`),
      o(`${MON}T11:00`, `${MON}T12:00`), // solapa → 10–12
      o(`${MON}T12:45`, `${MON}T14:00`), // deja 12:00–12:45 (< 1 h)
      o(null), // sin fecha: no cuenta
    ], "morning");
    expect(asLocal(slots)).toEqual(["07:00-08:00", "09:00-10:00", "14:00-15:00"]);
  });

  it("recorta al turno y fin ≤ inicio cuenta como 1 h", () => {
    expect(asLocal(freeSlots(MON, [o(`${MON}T05:00`, `${MON}T08:00`), o(`${MON}T14:30`, `${MON}T18:00`)], "morning"))).toEqual([
      "08:00-14:30",
    ]);
    expect(asLocal(freeSlots(MON, [o(`${MON}T12:00`, `${MON}T11:00`)], "morning"))).toEqual(["07:00-12:00", "13:00-15:00"]);
    expect(asLocal(freeSlots(MON, [o(`${MON}T13:00`, `${MON}T15:00`)], "afternoon"))).toEqual(["15:00-22:00"]);
    // Orden de la víspera hasta las 10:00 ocupa el inicio del turno.
    expect(asLocal(freeSlots(MON, [o("2027-01-10T20:00", `${MON}T10:00`)], "morning"))).toEqual(["10:00-15:00"]);
  });
});

const LV: WeekShift[] = ([1, 2, 3, 4, 5] as const).map((weekday) => ({ weekday, shift: "morning" }));
const T: Record<string, PlanningTechnician> = {
  ana: { id: "t-ana", name: "Ana", phone: "600", specialty: "Gas", week: LV, exceptions: [] },
  beto: { id: "t-beto", name: "Beto", week: LV, exceptions: [] },
  // Solo fines de semana por la tarde: el lunes descansa.
  cris: { id: "t-cris", name: "Cris", week: [{ weekday: 6, shift: "afternoon" }, { weekday: 7, shift: "afternoon" }], exceptions: [] },
};
let seq = 0;
const order = (
  start: string,
  technician: string | null,
  name: string | null = null,
  end: string | null = null,
  status: PlanningOrder["status"] = "assigned",
): PlanningOrder =>
  ({
    id: `o${++seq}`,
    code: `OT-${seq}`,
    title: "t",
    priority: "medium",
    status: technician ? status : "pending",
    client_name: "C",
    technician_name: name,
    technician_id: technician,
    scheduled_start: at(start),
    scheduled_end: end ? at(end) : null,
  }) as PlanningOrder;

describe("Issue #32/#65 · board (criterios 1, 2, 5)", () => {
  it("Día: orden Trabajando→Disponible→Descanso, luego «Inactivo» y «Sin asignar»; huecos por turno; día por fecha de Madrid", () => {
    const orders = [
      order(`${MON}T09:00`, T.beto.id, "Beto", `${MON}T10:00`),
      order(`${MON}T10:00`, "t-old", "Zoe"), // técnico que ya no está activo
      order(`${MON}T11:00`, null),
      order("2027-01-12T00:30", T.ana.id, "Ana"), // 23:30Z del 11 → día 12 en Madrid
    ];
    const plan = buildDayPlan(MON, MON, [T.cris, T.ana, T.beto], orders, ms(`${MON}T09:30`));
    expect(plan.rows.map((r) => [r.row.name, r.row.state, r.row.inactive])).toEqual([
      ["Beto", "working", false],
      ["Ana", "available", false],
      ["Cris", "rest", false],
      ["Zoe", null, true],
      ["Sin asignar", null, false],
    ]);
    const [beto, ana, cris, zoe, none] = plan.rows;
    expect(ana.row).toMatchObject({ phone: "600", specialty: "Gas" });
    expect(ana.orders).toHaveLength(0);
    expect(asLocal(ana.slots)).toEqual(["07:00-15:00"]);
    expect(beto.orders.map((x) => x.id)).toEqual([orders[0].id]);
    expect(asLocal(beto.slots)).toEqual(["07:00-09:00", "10:00-15:00"]);
    expect(cris).toMatchObject({ shift: null, slots: [] });
    expect(zoe.orders).toHaveLength(1);
    expect(zoe.slots).toEqual([]);
    expect(none.orders).toHaveLength(1);
    expect(none.slots).toEqual([]);
  });

  it("estado: hoy solo cuenta in_progress o assigned en curso; otro día, cualquier orden no cancelada", () => {
    const later = order(`${MON}T11:00`, T.beto.id, "Beto", `${MON}T12:00`);
    const running = order(`${MON}T07:00`, T.ana.id, "Ana", `${MON}T08:00`, "in_progress");
    const today = buildDayPlan(MON, MON, [T.ana, T.beto], [later, running], ms(`${MON}T10:30`));
    expect(Object.fromEntries(today.rows.map((r) => [r.row.name, r.row.state]))).toMatchObject({ Ana: "working", Beto: "available" });

    const tue = "2027-01-12";
    const cancelled = order(`${tue}T09:00`, T.ana.id, "Ana", null, "cancelled");
    const assigned = order(`${tue}T13:00`, T.beto.id, "Beto");
    const other = buildDayPlan(tue, MON, [T.ana, T.beto], [cancelled, assigned], ms(`${MON}T10:30`));
    expect(Object.fromEntries(other.rows.map((r) => [r.row.name, r.row.state]))).toMatchObject({ Ana: "available", Beto: "working" });
  });

  it("filtro por estado (?status=): técnicos del estado; «Sin asignar» siempre; parámetro inválido = Todos", () => {
    const plan = buildDayPlan(MON, MON, [T.ana, T.beto, T.cris], [order(`${MON}T09:00`, T.beto.id, "Beto", `${MON}T10:00`)], ms(`${MON}T09:30`));
    const names = (state: Parameters<typeof filterRows>[1]) => {
      const { technicians, unassigned } = filterRows(plan.rows, state);
      return [technicians.map((r) => r.row.name), unassigned.map((r) => r.row.name)];
    };
    expect(names(null)).toEqual([["Beto", "Ana", "Cris"], ["Sin asignar"]]);
    expect(names("working")).toEqual([["Beto"], ["Sin asignar"]]);
    expect(names("available")).toEqual([["Ana"], ["Sin asignar"]]);
    expect(names("rest")).toEqual([["Cris"], ["Sin asignar"]]);
    expect(parseStateParam("rest")).toBe("rest");
    expect(parseStateParam("all")).toBeNull();
    expect(parseStateParam(["working", "rest"])).toBe("working");
    expect(parseStateParam(undefined)).toBeNull();
  });

  it("Técnico: 7 días siempre; día de referencia = hoy en la semana, si no el lunes; descanso sin huecos", () => {
    const empty = buildTechnicianPlan(MON, "2027-01-13", [T.ana], []);
    expect(empty.days.map((d) => d.date)).toEqual(["2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15", "2027-01-16", "2027-01-17"]);
    expect(empty.reference).toBe("2027-01-13");
    expect(buildTechnicianPlan(MON, "2027-02-01", [T.ana], []).reference).toBe(MON);
    expect(empty.rows.map((r) => r.row.name)).toEqual(["Ana", "Sin asignar"]);
    expect(empty.rows[0].cells.map((c) => c.slots.length)).toEqual([1, 1, 1, 1, 1, 0, 0]);
    expect(empty.rows[0].cells.map((c) => c.shift)).toEqual(["morning", "morning", "morning", "morning", "morning", null, null]);

    // Fuera de la semana de hoy, el estado se calcula el lunes: orden del lunes → Trabajando.
    const mondayOrder = buildTechnicianPlan(MON, "2027-02-01", [T.ana, T.cris], [order(`${MON}T09:00`, T.ana.id, "Ana")]);
    expect(mondayOrder.rows.map((r) => r.row.state)).toEqual(["working", "rest", null]);

    const plan = buildTechnicianPlan(MON, MON, [T.ana], [
      order(`${SAT}T10:00`, T.ana.id, "Ana"),
      order("2027-01-13T10:00", "t-old", "Zoe"),
      order("2027-01-13T12:00", null),
    ]);
    const ana = plan.rows.find((r) => r.row.name === "Ana")!;
    expect(ana.cells.find((c) => c.date === SAT)).toMatchObject({ slots: [], shift: null });
    expect(ana.cells.find((c) => c.date === SAT)!.orders).toHaveLength(1);
    const zoe = plan.rows.find((r) => r.row.name === "Zoe")!;
    expect(zoe.row.inactive).toBe(true);
    for (const row of [zoe, plan.rows.at(-1)!]) expect(row.cells.every((c) => c.slots.length === 0)).toBe(true);
    expect(plan.rows.at(-1)!.row.id).toBeNull();
  });
});

describe("Issue #32 · órdenes de varios días (criterio 7)", () => {
  // Lunes 13:00 → miércoles 10:00 (Madrid), asignada a Ana (mañana L–V).
  const multi = () => order(`${MON}T13:00`, T.ana.id, "Ana", "2027-01-13T10:00");
  const span = (e: { dayStart: string | null; dayEnd: string | null }) =>
    asLocal([{ start: e.dayStart!, end: e.dayEnd! }])[0];

  it("Día: inicio hasta las 22:00, intermedio eje entero sin huecos, final 7:00→fin y hueco después; «En proceso» en continuación", () => {
    const m = multi();
    const day = (date: string) => buildDayPlan(date, MON, [T.ana], [m]).rows[0];
    const mon = day(MON);
    expect(mon.orders).toHaveLength(1);
    expect(mon.orders[0].continued).toBe(false);
    expect(span(mon.orders[0])).toBe("13:00-22:00");
    expect(asLocal(mon.slots)).toEqual(["07:00-13:00"]);
    const tue = day("2027-01-12");
    expect(tue.orders[0].continued).toBe(true);
    expect(span(tue.orders[0])).toBe("07:00-22:00");
    expect(tue.slots).toEqual([]);
    const wed = day("2027-01-13");
    expect(wed.orders[0].continued).toBe(true);
    expect(span(wed.orders[0])).toBe("07:00-10:00");
    expect(asLocal(wed.slots)).toEqual(["10:00-15:00"]);
    expect(day("2027-01-14").orders).toHaveLength(0);
    // Termina a las 08:30 del último día: hueco 08:30–15:00. Termina a medianoche: no aparece el día siguiente.
    const early = order(`${MON}T15:00`, T.ana.id, "Ana", "2027-01-12T08:30");
    expect(asLocal(buildDayPlan("2027-01-12", MON, [T.ana], [early]).rows[0].slots)).toEqual(["08:30-15:00"]);
    const midnight = order(`${MON}T15:00`, T.ana.id, "Ana", "2027-01-12T00:00");
    expect(buildDayPlan("2027-01-12", MON, [T.ana], [midnight]).rows[0].orders).toHaveLength(0);
  });

  it("Semana y Técnico: la orden aparece en cada día que abarca, «En proceso» solo en los de continuación", () => {
    const m = multi();
    const week = buildWeekPlan(MON, MON, [m]);
    expect(week.days.map((d) => d.items.map((i) => i.continued))).toEqual([[false], [true], [true], [], [], [], []]);
    const tech = buildTechnicianPlan(MON, MON, [T.ana], [m]);
    expect(tech.days.map((d) => d.count)).toEqual([1, 1, 1, 0, 0, 0, 0]);
    const ana = tech.rows[0];
    expect(ana.cells.map((c) => c.orders.length)).toEqual([1, 1, 1, 0, 0, 0, 0]);
    expect(ana.cells[1].slots).toEqual([]);
    expect(asLocal(ana.cells[2].slots)).toEqual(["10:00-15:00"]);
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
