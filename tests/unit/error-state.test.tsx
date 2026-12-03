import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import AdminError from "@/app/(admin)/error";
import TechnicianError from "@/app/(technician)/error";

/*
 * Issue #26 · criterio 1 (y 6): la pantalla de error de carga dentro del menú muestra
 * mensaje propio, «Reintentar» y el digest como código, nunca el mensaje interno.
 * Se cubre con render porque provocar un fallo real de carga exige tocar producción o la BD.
 */
afterEach(cleanup);

describe.each([
  ["admin", AdminError, "/dashboard"],
  ["técnico", TechnicianError, "/my-orders"],
])("error.tsx (%s)", (_name, Boundary, home) => {
  it("muestra mensaje propio, Reintentar y código sin detalles internos", () => {
    const retry = vi.fn();
    const error = Object.assign(new Error('relation "clients" SQL secreto 42P01'), { digest: "1234567890" });
    const { container } = render(<Boundary error={error} retry={retry} />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("No se pudo cargar esta página");
    expect(screen.getByText("1234567890")).toBeTruthy();
    expect(container.textContent).not.toContain("SQL secreto");
    expect(container.querySelector("main")).toBeNull(); // dentro del <main> del menú
    if (home) expect(screen.getByRole("link").getAttribute("href")).toBe(home);

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});

/* Issue #27 (§6.6): la pantalla de error global usa la marca FlowFix. */
describe("GlobalError: marca", () => {
  it("título de pestaña y encabezado con FlowFix, sin FLOW", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { default: GlobalError } = await import("@/app/global-error");
    const html = renderToStaticMarkup(<GlobalError error={new Error("x")} retry={() => {}} />);
    expect(html).toContain("<title>Error · FlowFix</title>");
    expect(html).toContain("FlowFix no está disponible");
    expect(html).not.toMatch(/\bFLOW\b/);
  });
});
