import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

/*
 * Issue #41 (corrección 1): piezas del panel que no necesitan navegador real.
 * B1 aviso de fin de semana · B4 leyenda de estados · B5 «x/y hechas» · C «En curso ahora».
 * Maquetación, modal y teclado: tests/e2e/dashboard.spec.ts.
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/work-orders/detail-action", () => ({ loadWorkOrderDetailAction: async () => ({ status: "error", message: "x" }) }));

const { TooltipProvider } = await import("@/components/ui/tooltip");
const { CalendarDialogContext } = await import("@/components/dashboard/calendar-context");
const { DayHeader, WeekendNotice } = await import("@/components/dashboard/day-parts");
const { InProgressCard } = await import("@/components/dashboard/in-progress-card");
const { StatusLegend } = await import("@/components/flow/status-badge");
const { EarningsChart } = await import("@/components/dashboard/earnings-chart");
const { EarningsChartCard } = await import("@/components/dashboard/earnings-chart-card");
const { ScheduledWeekCard } = await import("@/components/dashboard/scheduled-week-card");

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

type Status = "pending" | "assigned" | "in_progress" | "completed";
const order = (n: number, status: Status = "assigned") => ({
  id: `00000000-0000-4000-e000-${String(n).padStart(12, "0")}`,
  code: `OT-${String(n).padStart(6, "0")}`,
  title: `Tarea ${n}`,
  priority: "medium" as const,
  status,
  client_name: `Cliente ${n}`,
  technician_name: `Técnico ${n}`,
  scheduled_start: "2026-12-09T08:00:00Z",
  scheduled_end: "2026-12-09T10:30:00Z",
});
const day = (date: string, items: ReturnType<typeof order>[]) => ({ date, isToday: false, items });

function withDialog(ui: ReactNode, api = { openOrder: vi.fn(), openDay: vi.fn() }) {
  render(
    <TooltipProvider>
      <CalendarDialogContext value={api}>{ui}</CalendarDialogContext>
    </TooltipProvider>,
  );
  return api;
}

describe("Issue #41 · calendario del panel", () => {
  it("B1: «N en fin de semana» solo con órdenes de sáb/dom y abre el modal con esos días", () => {
    const empty = withDialog(<WeekendNotice days={[day("2026-12-12", []), day("2026-12-13", [])]} />);
    expect(screen.queryByRole("button", { name: /en fin de semana/ })).toBeNull();
    expect(empty.openDay).not.toHaveBeenCalled();
    cleanup();

    const api = withDialog(
      <WeekendNotice days={[day("2026-12-12", [order(1), order(2)]), day("2026-12-13", [order(3)])]} />,
    );
    const notice = screen.getByRole("button", { name: "3 en fin de semana" });
    fireEvent.click(notice);
    expect(api.openDay).toHaveBeenCalledWith(["2026-12-12", "2026-12-13"], notice);
  });

  it("B4: leyenda de estados con los 4 estados del calendario", () => {
    render(<StatusLegend />);
    const items = within(screen.getByRole("list", { name: "Leyenda de estados" })).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual(["Pendiente", "Asignada", "En curso", "Completada"]);
  });

  it("B5: bajo el día, «x/y hechas» y el recuento completo; sin órdenes, sin barra", () => {
    render(<DayHeader day={day("2026-12-09", [order(1, "completed"), order(2), order(3, "completed")])} />);
    expect(screen.getByText("2/3 hechas")).toBeTruthy();
    expect(screen.getByText("3 órdenes")).toBeTruthy();
    cleanup();
    render(<DayHeader day={day("2026-12-10", [])} />);
    expect(screen.queryByText(/hechas/)).toBeNull();
  });

  it("C/F1: «En curso ahora» con hora, tarea, cliente y técnico; vacío con mensaje; 6 visibles y «Ver N más»/«Ver menos» en la misma rejilla", () => {
    render(
      <TooltipProvider>
        <InProgressCard inProgress={{ total: 0, orders: [] }} />
      </TooltipProvider>,
    );
    expect(screen.getByText("Ninguna orden en curso ahora.")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();

    const six = [1, 2, 3, 4, 5, 6].map((n) => order(n, "in_progress"));
    render(
      <TooltipProvider>
        <InProgressCard inProgress={{ total: 6, orders: six }} />
      </TooltipProvider>,
    );
    const rows = within(screen.getByRole("list", { name: "Órdenes en curso" })).getAllByRole("button");
    expect(rows).toHaveLength(6);
    expect(rows[0].getAttribute("aria-haspopup")).toBe("dialog");
    for (const text of ["Tarea 1", "Cliente 1", "Técnico 1"]) expect(rows[0].textContent).toContain(text);
    expect(rows[0].textContent).toMatch(/\d{2}:\d{2}/);
    expect(screen.queryByRole("button", { name: /^Ver \d+ más/ })).toBeNull(); // con 6, sin botón
    // E1: la tarjeta entera es el botón; sin enlaces ni otros controles dentro.
    for (const tile of rows) expect(tile.querySelector("a, button, [tabindex]")).toBeNull();
    expect(screen.getByRole("list", { name: "Órdenes en curso" }).querySelector("a")).toBeNull();
    cleanup();

    const nine = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => order(n, "in_progress"));
    render(
      <TooltipProvider>
        <InProgressCard inProgress={{ total: 9, orders: nine }} />
      </TooltipProvider>,
    );
    const list = screen.getByRole("list", { name: "Órdenes en curso" });
    expect(within(list).getAllByRole("button")).toHaveLength(6);
    expect(screen.queryByRole("link")).toBeNull(); // sustituye al enlace «Ver las N…»
    const toggle = screen.getByRole("button", { name: "Ver 3 más" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.getAttribute("aria-controls")).toBe(list.id);
    expect(list.id).toBeTruthy();
    expect(toggle.querySelector("svg[aria-hidden='true']")).not.toBeNull(); // chevron
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.textContent).toBe("Ver menos");
    expect(within(list).getAllByRole("button")).toHaveLength(9); // misma rejilla
    expect(within(list).getByRole("button", { name: /Tarea 9/ })).toBeTruthy();
    fireEvent.click(toggle);
    expect(within(list).getAllByRole("button")).toHaveLength(6);
    expect(toggle.textContent).toBe("Ver 3 más");
  });

  it("E3 (#49 F-PAN-1): «Ganancias vs completadas» accesible: valores por periodo con teclado/ratón, tabla oculta y estado vacío", () => {
    const periods = [
      { key: "a", label: "lun 7", longLabel: "Lunes 7 de diciembre", earningsCents: 12050, completed: 2, isCurrent: false },
      { key: "b", label: "mar 8", longLabel: "Martes 8 de diciembre", earningsCents: 0, completed: 0, isCurrent: true },
    ];
    render(<EarningsChart periods={periods} title="Ganancias sin IVA y órdenes completadas, esta semana, por día" />);
    // Nombre accesible de <figure> por <figcaption> (jsdom no lo calcula; en navegador lo cubre el E2E).
    const figure = document.querySelector("figure") as HTMLElement;
    expect(figure.querySelector("figcaption")?.textContent).toBe("Ganancias sin IVA y órdenes completadas, esta semana, por día");
    const points = within(figure).getAllByRole("img", { name: /ganancias/ });
    // formatMoney separa cifra y € con espacio de no separación.
    expect(points.map((p) => p.getAttribute("aria-label")?.replace(/\s/g, " "))).toEqual([
      "Lunes 7 de diciembre: 120,50 € de ganancias, 2 completadas",
      "Martes 8 de diciembre: 0,00 € de ganancias, 0 completadas",
    ]);
    for (const p of points) expect(p.tabIndex).toBe(0);
    fireEvent.focus(points[0]);
    expect(within(figure).getByText(/120,50\s€ sin IVA/)).toBeTruthy();
    fireEvent.blur(points[0]);
    expect(within(figure).queryByText(/120,50\s€ sin IVA/)).toBeNull();
    fireEvent.mouseEnter(points[1]);
    expect(within(figure).getByText("0 completadas")).toBeTruthy();
    const table = within(figure).getByRole("table", { name: "Ganancias sin IVA y órdenes completadas, esta semana, por día" });
    expect(table.closest(".sr-only")).not.toBeNull();
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Periodo", "Ganancias sin IVA", "Completadas"]);
    const cells = within(table).getAllByRole("row").slice(1).map((r) => r.textContent?.replace(/\s/g, " "));
    expect(cells).toEqual(["Lunes 7 de diciembre120,50 €2", "Martes 8 de diciembre0,00 €0"]);
    cleanup();

    // Tarjeta: título y estado vacío sin gráfico cuando no hay completadas ni ganancias.
    const empty = periods.map((p) => ({ ...p, earningsCents: 0, completed: 0 }));
    render(<EarningsChartCard chart={{ range: "day", periods: empty }} tools={null} />);
    expect(screen.getByRole("heading", { name: "Ganancias vs completadas" })).toBeTruthy();
    expect(screen.getByText("Sin órdenes completadas en este periodo.")).toBeTruthy();
    expect(document.querySelector("figure")).toBeNull();
    cleanup();
    render(<EarningsChartCard chart={{ range: "week", periods }} tools={null} />);
    expect(document.querySelector("figure")).not.toBeNull();
    expect(screen.queryByText("Sin órdenes completadas en este periodo.")).toBeNull();
  });

  it("F2: «Programadas · semana»: total lun–vie (sin sáb/dom), número visible por día y hoy resaltado", () => {
    const mk = (date: string, n: number, isToday = false) => ({ date, isToday, items: Array.from({ length: n }, (_, i) => order(i + 1)) });
    render(
      <ScheduledWeekCard
        week={{
          monday: "2026-12-07",
          today: "2026-12-09",
          days: [mk("2026-12-07", 2), mk("2026-12-08", 0), mk("2026-12-09", 3, true), mk("2026-12-10", 1), mk("2026-12-11", 4), mk("2026-12-12", 5), mk("2026-12-13", 6)],
        }}
      />,
    );
    const card = document.querySelector('[aria-labelledby="scheduled-week-label"]') as HTMLElement;
    expect(card.querySelector("#scheduled-week-label")?.textContent).toBe("Programadas · semana");
    expect(card.textContent).toContain("10"); // 2+0+3+1+4, sin el fin de semana (11)
    const chart = within(card).getByRole("img");
    expect(chart.getAttribute("aria-label")).toMatch(/: 2; .*: 0; .*: 3; .*: 1; .*: 4$/);
    const cols = [...chart.children] as HTMLElement[];
    expect(cols).toHaveLength(5);
    expect(cols.map((c) => c.firstElementChild?.textContent)).toEqual(["2", "0", "3", "1", "4"]);
    const today = cols.filter((c) => c.dataset.today !== undefined);
    expect(today).toHaveLength(1);
    expect(today[0].firstElementChild?.textContent).toBe("3");
    expect(today[0].firstElementChild?.className).toMatch(/font-bold/);
    expect(cols[0].firstElementChild?.className).not.toMatch(/font-bold/);
  });
});
