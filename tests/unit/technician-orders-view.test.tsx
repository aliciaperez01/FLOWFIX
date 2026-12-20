import { cleanup, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { MyWorkOrderRow } from "@/lib/work-orders/queries";

/*
 * Vista del técnico (SPEC F-OT-4; ARCHITECTURE §6.4): activas agrupadas por debajo de 1024 px y
 * dirección que abre Google Maps. El reparto por días, en my-orders-groups.test.ts; el ancho, en e2e.
 */
const listMyWorkOrders = vi.fn();
const getMyWorkOrder = vi.fn();
vi.mock("@/lib/auth/session", () => ({ requireRole: async () => ({ id: "t", role: "technician" }) }));
vi.mock("@/lib/work-orders/queries", () => ({
  listMyWorkOrders,
  getMyWorkOrder,
  listMyWorkOrderHistory: async () => [],
}));
vi.mock("@/lib/photos/queries", () => ({ listWorkOrderPhotos: async () => [] }));
vi.mock("@/lib/work-orders/actions", () => ({ startWorkOrderAction: vi.fn(), completeWorkOrderAction: vi.fn() }));

const { default: MyOrdersPage } = await import("@/app/(technician)/my-orders/page");
const { default: MyOrderDetailPage } = await import("@/app/(technician)/my-orders/[id]/page");

beforeAll(() => {
  // jsdom no lo trae (lo usa TruncatedText).
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-18T10:00:00Z") });
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterEach(cleanup);

const order = (code: string, scheduled_start: string | null, status: MyWorkOrderRow["status"] = "assigned") =>
  ({
    id: code, code, title: `Título ${code}`, priority: "medium", status, scheduled_start, scheduled_end: null,
    client_name: "Cliente", client_address: null,
  }) as MyWorkOrderRow;

async function renderList(orders: MyWorkOrderRow[], view?: string) {
  listMyWorkOrders.mockResolvedValue(orders);
  return render(await MyOrdersPage({ searchParams: Promise.resolve(view ? { view } : {}) }), { wrapper: TooltipProvider });
}

/* [encabezado accesible, códigos] de cada grupo, en el orden del documento. */
function readGroups() {
  const region = screen.getByRole("region", { name: "Tareas pendientes" });
  const headings = within(region).getAllByRole("heading", { level: 2 });
  const lists = within(region).getAllByRole("list");
  expect(lists).toHaveLength(headings.length);
  return headings.map((heading, i) => {
    expect(lists[i].getAttribute("aria-labelledby")).toBe(heading.id);
    const name = heading.querySelector(".sr-only")?.textContent ?? heading.textContent;
    expect(within(region).getByRole("list", { name: name! })).toBe(lists[i]);
    return [name, within(lists[i]).getAllByRole("link").map((a) => a.getAttribute("href")!.split("/").pop())];
  });
}

it("activas: grupos en orden, cada orden una sola vez y sin ids repetidos con el bento", async () => {
  const { container } = await renderList([
    order("sin-fecha", null),
    order("dia-20", "2026-12-20T08:00:00Z"),
    order("hoy", "2026-12-18T12:00:00Z"),
    order("dia-19", "2026-12-19T08:00:00Z"),
    order("atrasada", "2026-12-17T08:00:00Z"),
    order("en-curso", "2026-12-19T09:00:00Z", "in_progress"),
  ]);

  expect(readGroups()).toEqual([
    ["En curso", ["en-curso"]],
    ["Atrasadas", ["atrasada"]],
    ["Hoy", ["hoy"]],
    ["sábado, 19 de diciembre", ["dia-19"]],
    ["domingo, 20 de diciembre", ["dia-20"]],
    ["Sin fecha", ["sin-fecha"]],
  ]);
  expect(screen.getAllByRole("article").length).toBeGreaterThan(0); // el bento está en el mismo DOM
  const ids = [...container.querySelectorAll("[id]")].map((el) => el.id);
  expect(ids).toEqual([...new Set(ids)]);
});

it("activas: los grupos vacíos no se muestran", async () => {
  await renderList([order("hoy", "2026-12-18T12:00:00Z")]);
  expect(readGroups()).toEqual([["Hoy", ["hoy"]]]);
});

it.each(["completed", "all"])("vista %s: lista plana en el orden recibido", async (view) => {
  await renderList([order("b", null, "completed"), order("a", "2026-12-17T08:00:00Z", "completed")], view);
  const list = screen.getByRole("list", { name: "Tareas pendientes" });
  expect(within(list).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/my-orders/b", "/my-orders/a"]);
  expect(screen.queryAllByRole("heading", { level: 2 })).toEqual([]);
  expect(screen.queryByRole("region", { name: "Tareas pendientes" })).toBeNull();
});

it("detalle: la dirección abre Google Maps en otra pestaña y lo avisa; sin dirección no hay enlace", async () => {
  const address = "C/ Peña & Cía #3, 2º; Sevilla";
  const detail = (client_address: string | null) => ({
    ...order("ot-1", null), client_address, client_phone: "954 000 001", description: null,
    started_at: null, completed_at: null, resolution_notes: null,
  });
  const open = async () => render(await MyOrderDetailPage({ params: Promise.resolve({ id: "ot-1" }) }));

  getMyWorkOrder.mockResolvedValue(detail(address));
  await open();
  const link = screen.getByRole("link", { name: /abre el mapa en otra pestaña/ });
  expect(link.textContent).toBe(`${address} (abre el mapa en otra pestaña)`);
  const url = new URL(link.getAttribute("href")!);
  expect(url.origin + url.pathname).toBe("https://www.google.com/maps/search/");
  expect(Object.fromEntries(url.searchParams)).toEqual({ api: "1", query: address });
  expect(url.hash).toBe("");
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.getAttribute("rel")).toContain("noopener");

  cleanup();
  getMyWorkOrder.mockResolvedValue(detail(null));
  const { container } = await open();
  expect(screen.getByRole("link", { name: "954 000 001" })).toBeTruthy();
  expect(container.querySelector('a[href*="google"], a[target="_blank"]')).toBeNull();
});
