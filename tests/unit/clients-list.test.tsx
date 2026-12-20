import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { ClientRow } from "@/lib/clients/queries";

/* Tarjetas de cliente (SPEC F-CLI-1; ARCHITECTURE §6.4). El ancho y los saltos de línea, en e2e. */
vi.mock("@/lib/clients/actions", () => ({
  createClientAction: vi.fn(),
  updateClientAction: vi.fn(),
  setClientActiveAction: vi.fn(),
}));

const { ClientsList } = await import("@/components/clients/clients-list");

beforeAll(() => {
  // jsdom no lo trae (lo usa TruncatedText).
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterAll(() => {
  vi.unstubAllGlobals();
});
afterEach(cleanup);

const client = (data: Partial<ClientRow>): ClientRow => ({
  id: "1", name: "Clínica Triana", tax_id: "B00000002", contact_name: "Marta Gil", phone: "954000002",
  email: "marta@example.com", address: "C/ Ejemplo 2, Sevilla", is_active: true, created_at: "", updated_at: "", ...data,
});
const empty = client({ id: "2", name: "Sin datos", tax_id: null, contact_name: null, phone: null, email: null, address: null, is_active: false });

const renderCards = () => {
  render(<ClientsList clients={[client({}), empty]} />, { wrapper: TooltipProvider });
  return within(screen.getByRole("list", { name: "Clientes" })).getAllByRole("listitem");
};
/* Pares etiqueta → valor de la tarjeta. */
const fields = (card: HTMLElement) =>
  Object.fromEntries([...card.querySelectorAll("dt")].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]));

it("F-CLI-1: cada tarjeta muestra todos los datos con etiqueta y «—» si están vacíos", () => {
  const [full, blank] = renderCards();
  expect(full.textContent).toContain("CIF/NIF B00000002");
  expect(within(full).getByText("Activo")).toBeInstanceOf(HTMLElement);
  expect(fields(full)).toEqual({
    Contacto: "Marta Gil", Teléfono: "954000002", Email: "marta@example.com", Dirección: "C/ Ejemplo 2, Sevilla",
  });

  expect(blank.textContent).toContain("CIF/NIF —");
  expect(within(blank).getByText("Inactivo")).toBeInstanceOf(HTMLElement);
  expect(fields(blank)).toEqual({ Contacto: "—", Teléfono: "—", Email: "—", Dirección: "—" });
});

it("§6.4: un único botón por tarjeta, con solo el nombre del cliente, abre el detalle", () => {
  const [card] = renderCards();
  expect(card.querySelectorAll("button, a, input, select, [tabindex]")).toHaveLength(1);
  fireEvent.click(within(card).getByRole("button", { name: "Clínica Triana" }));
  expect(screen.getByRole("dialog", { name: "Clínica Triana" })).toBeInstanceOf(HTMLElement);
});
