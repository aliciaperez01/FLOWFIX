// Issue #63 · Turnos (SPEC F-TEC-3/4, RN-09): funciones puras de src/lib/shifts y resumen en Actividad.
import { describe, expect, it } from "vitest";

import { summarizeActivity } from "@/lib/activity/summary";
import { shiftExceptionSchema } from "@/lib/shifts/schema";
import {
  extraError,
  isoWeekday,
  isoWeekDates,
  restDaysInWeek,
  SHIFT_WINDOWS,
  shiftOn,
  weekError,
  type WeekShift,
} from "@/lib/shifts/shifts";

const MON_FRI: WeekShift[] = ([1, 2, 3, 4, 5] as const).map((weekday) => ({ weekday, shift: "morning" }));
// 2026-12-14 es lunes.
const MON = "2026-12-14";

describe("CA-4 · src/lib/shifts", () => {
  it("ventanas, días ISO, turno del día, días libres y comprobaciones previas siguen RN-09", () => {
    expect(SHIFT_WINDOWS).toEqual({ morning: { start: "07:00", end: "15:00" }, afternoon: { start: "14:00", end: "22:00" } });
    expect(isoWeekday(MON)).toBe(1);
    expect(isoWeekday("2026-12-20")).toBe(7);
    expect(isoWeekDates("2026-12-17")).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]);
    expect(isoWeekDates("2026-12-31")[6]).toBe("2027-01-03");

    const exceptions = [
      { date: "2026-12-16", kind: "off" as const, shift: null },
      { date: "2026-12-19", kind: "extra" as const, shift: "afternoon" as const },
    ];
    expect(shiftOn(MON, MON_FRI, exceptions)).toBe("morning");
    expect(shiftOn("2026-12-16", MON_FRI, exceptions)).toBeNull(); // la excepción manda
    expect(shiftOn("2026-12-19", MON_FRI, exceptions)).toBe("afternoon");
    expect(restDaysInWeek(MON, MON_FRI, [])).toBe(2);
    expect(restDaysInWeek(MON, MON_FRI, exceptions)).toBe(2); // +1 libre −1 extra

    expect(weekError(MON_FRI)).toBeNull();
    expect(weekError([...MON_FRI, { weekday: 6, shift: "afternoon" }])).toMatch(/máximo 5 días/);
    expect(weekError([{ weekday: 1, shift: "morning" }, { weekday: 1, shift: "afternoon" }])).toMatch(/un turno/);

    expect(extraError(MON, MON_FRI, [])).toMatch(/ya tiene turno/);
    expect(extraError("2026-12-19", MON_FRI, [])).toMatch(/menos de 2 días libres/);
    expect(extraError("2026-12-19", MON_FRI, [{ date: "2026-12-16", kind: "off", shift: null }])).toBeNull();
  });

  it("el alta de excepción exige motivo en el libre y turno en el extra; fecha real", () => {
    expect(shiftExceptionSchema.safeParse({ date: MON, kind: "off", shift: "", reason: "" }).success).toBe(false);
    expect(shiftExceptionSchema.safeParse({ date: MON, kind: "extra", shift: "", reason: "" }).success).toBe(false);
    expect(shiftExceptionSchema.safeParse({ date: "2026-02-30", kind: "off", shift: "", reason: "x" }).success).toBe(false);
    expect(shiftExceptionSchema.parse({ date: MON, kind: "off", shift: "morning", reason: "Vacaciones" }))
      .toEqual({ date: MON, kind: "off", shift: null, reason: "Vacaciones" });
  });
});

describe("CA-3 · resumen de turnos en Actividad", () => {
  const name = () => null;
  const sum = (details: unknown) => summarizeActivity("update", "technician", details, name);

  it("resume la semana y las excepciones, sin mostrar el motivo", () => {
    const shifts = MON_FRI.map(({ weekday, shift }) => ({ weekday, shift }));
    expect(sum({ full_name: "Ana", shifts })).toBe("Semana: L–V mañana");
    expect(sum({ full_name: "Ana", shifts: [
      { weekday: 1, shift: "morning" }, { weekday: 2, shift: "morning" }, { weekday: 4, shift: "morning" },
      { weekday: 6, shift: "afternoon" }, { weekday: 7, shift: "afternoon" },
    ] })).toBe("Semana: L–M, J mañana · S–D tarde");
    expect(sum({ full_name: "Ana", shifts: [] })).toBe("Semana: todos los días libres");
    expect(sum({ full_name: "Ana", shift_exception: { op: "add", date: "2026-12-20", kind: "off", shift: null } }))
      .toBe("Añade libre el 20/12");
    expect(sum({ full_name: "Ana", shift_exception: { op: "remove", date: "2026-12-19", kind: "extra", shift: "afternoon" } }))
      .toBe("Quita turno extra (tarde) el 19/12");
    const withReason = sum({ shift_exception: { op: "add", date: "2026-12-20", kind: "off", reason: "Baja médica" } });
    expect(withReason).not.toContain("Baja");
  });
});
