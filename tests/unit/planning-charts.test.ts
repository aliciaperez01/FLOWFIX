// Issue #42 · Gráficos de Planificación (SPEC F-PLAN-2, ARCHITECTURE §6.4).
// Mismos planes que el calendario: cifras = calendario, sin canceladas,
// varios días en cada día, 1 h sin fin, solapes fundidos. Desde #65 (F-PLAN-3): 7 días.
// #69: se quitó el gráfico «Disponibilidad» (F-PLAN-2); sus casos se eliminan.
process.env.TZ = "UTC";

import { describe, expect, it } from "vitest";

import { buildDayPlan, buildTechnicianPlan, type PlanningOrder } from "@/lib/planning/board";
import { dayWorkload, weekWorkload } from "@/lib/planning/charts";
import type { WeekShift } from "@/lib/shifts/shifts";
import { zonedLocalToIso } from "@/lib/work-orders/dates";

const at = (local: string) => zonedLocalToIso(local) as string;
const MON = "2027-01-11"; // lunes CET
const days = (shift: WeekShift["shift"], list: number[]) => list.map((weekday) => ({ weekday, shift })) as WeekShift[];
const T = {
  ana: { id: "t-ana", name: "Ana López", week: days("morning", [1, 2, 3, 4, 5]), exceptions: [] },
  beto: { id: "t-beto", name: "Beto", week: days("afternoon", [1, 2, 3, 4, 5]), exceptions: [] },
  cris: { id: "t-cris", name: "Cris", week: days("afternoon", [6, 7]), exceptions: [] }, // el lunes descansa
};
let seq = 0;
const order = (
  start: string,
  technician: string | null,
  status: PlanningOrder["status"],
  end: string | null = null,
): PlanningOrder =>
  ({
    id: `o${++seq}`,
    code: `OT-${seq}`,
    title: "t",
    priority: "medium",
    status,
    client_name: "C",
    technician_name: technician,
    technician_id: technician,
    scheduled_start: at(start),
    scheduled_end: end ? at(end) : null,
  }) as PlanningOrder;

describe("Issue #42 · carga de trabajo (criterios 1 y 2)", () => {
  it("Día: una columna por técnico, por estado; canceladas fuera; pendientes aparte; total = calendario", () => {
    const orders = [
      order(`${MON}T09:00`, T.ana.id, "assigned"),
      order(`${MON}T11:00`, T.ana.id, "in_progress"),
      order(`${MON}T13:00`, T.ana.id, "completed"),
      order(`${MON}T14:00`, T.ana.id, "cancelled"),
      order(`${MON}T10:00`, null, "pending"),
    ];
    const plan = buildDayPlan(MON, MON, [T.ana, T.beto], orders);
    const chart = dayWorkload(plan);
    expect(chart.by).toBe("technician");
    const ana = chart.bars.find((b) => b.key === T.ana.id)!;
    expect(ana.counts).toEqual({ assigned: 1, in_progress: 1, completed: 1 });
    expect(ana.total).toBe(3);
    expect(chart.bars.find((b) => b.key === T.beto.id)!.total).toBe(0);
    expect(chart.pending).toBe(1);
    expect(chart.total).toBe(3);
    // Coincide con el calendario (sin contar la cancelada, que la consulta ya excluye).
    const calendar = plan.rows.filter((r) => r.row.id).flatMap((r) => r.orders).filter((o) => o.status !== "cancelled");
    expect(chart.total).toBe(calendar.length);
  });

  it("Semana/Técnico: una columna por día lun–dom; orden de varios días cuenta en cada día; sábado en su columna", () => {
    const orders = [
      order(`${MON}T15:00`, T.ana.id, "in_progress", "2027-01-13T11:00"), // lun–mié
      order("2027-01-15T10:00", T.beto.id, "assigned"),
      order("2027-01-16T10:00", T.beto.id, "assigned"), // sábado
    ];
    const plan = buildTechnicianPlan(MON, MON, [T.ana, T.beto], orders);
    const chart = weekWorkload(plan);
    expect(chart.by).toBe("day");
    expect(chart.bars.map((b) => b.key)).toEqual(["2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15", "2027-01-16", "2027-01-17"]);
    expect(chart.bars.map((b) => b.counts.in_progress)).toEqual([1, 1, 1, 0, 0, 0, 0]);
    expect(chart.bars.map((b) => b.counts.assigned)).toEqual([0, 0, 0, 0, 1, 1, 0]);
    expect(chart.bars[0].isToday).toBe(true);
    expect(chart.weekend).toBe(0);
    // Cada columna = órdenes del calendario ese día.
    plan.days.forEach((day, i) => {
      const n = plan.rows.reduce((acc, r) => acc + r.cells[i].orders.length, 0);
      expect(chart.bars[i].total, day.date).toBe(n);
    });
  });
});
