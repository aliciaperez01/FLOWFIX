// Issue #49 parte 2 · Servicios y presupuestos (SPEC §3.8, RN-07/08; DATABASE §3 fórmula, §4 errores).
// Funciones puras: importes, validación, traducción de errores, resumen del registro y pestañas.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ActivityTabs } from "@/components/billing/activity-tabs";
import { summarizeActivity } from "@/lib/activity/summary";
import { BILLING_ERRORS, billingErrorMessage } from "@/lib/billing/errors";
import { centsToEurosInput, eurosToCents, lineAmounts, totalAmounts } from "@/lib/billing/money";
import { parseQuoteFilters, parseServiceFilters, quoteSchema, serviceSchema } from "@/lib/billing/validation";

const ID = "00000000-0000-4000-e000-000000000001";

describe("#49 · importes (DATABASE §3: round(q×p), round(base×iva/100), suma de líneas)", () => {
  it("calcula línea y totales en céntimos, redondeando mitades hacia arriba y sin error de coma flotante", () => {
    // 1,5 × 33,33 € = 4999,5 c → 5000; IVA 21 % = 1050
    expect(lineAmounts({ quantity: 1.5, unit_price_cents: 3333, vat_rate: 21 })).toEqual({ base_cents: 5000, vat_cents: 1050, total_cents: 6050 });
    // 0,1 × 10,05 € = 100,5 c → 101; IVA 10,5 % = 10,605 → 11
    expect(lineAmounts({ quantity: 0.1, unit_price_cents: 1005, vat_rate: 10.5 })).toEqual({ base_cents: 101, vat_cents: 11, total_cents: 112 });
    // Totales = suma de líneas redondeadas (no redondeo del total)
    expect(totalAmounts([
      { quantity: 1.5, unit_price_cents: 3333, vat_rate: 21 },
      { quantity: 0.1, unit_price_cents: 1005, vat_rate: 10.5 },
      { quantity: 3, unit_price_cents: 1000, vat_rate: 0 },
    ])).toEqual({ base_cents: 8101, vat_cents: 1061, total_cents: 9162 });
    expect(totalAmounts([])).toEqual({ base_cents: 0, vat_cents: 0, total_cents: 0 });
  });

  it("euros con coma ↔ céntimos (F-SRV-1)", () => {
    expect(eurosToCents("45,50")).toBe(4550);
    expect(eurosToCents("12,5")).toBe(1250);
    expect(eurosToCents(" 12.05 ")).toBe(1205);
    expect(eurosToCents("1200")).toBe(120000);
    for (const bad of ["", "-1", "1,234", "abc", "1.000,00", "12345678"]) expect(eurosToCents(bad)).toBeNull();
    expect(centsToEurosInput(4550)).toBe("45,50");
    expect(centsToEurosInput(5)).toBe("0,05");
    expect(eurosToCents(centsToEurosInput(123456))).toBe(123456);
  });
});

describe("#49 · validación en servidor", () => {
  it("servicio: nombre obligatorio, precio en euros, IVA 0..100", () => {
    expect(serviceSchema.parse({ name: " Revisión ", description: "", price: "45,50", vat_rate: "21" }))
      .toEqual({ name: "Revisión", description: null, price: 4550, vat_rate: 21 });
    const bad = serviceSchema.safeParse({ name: " ", description: "", price: "-3", vat_rate: "101" });
    expect(bad.success).toBe(false);
    expect(bad.error!.issues.map((i) => i.path[0]).sort()).toEqual(["name", "price", "vat_rate"]);
  });

  it("presupuesto: cliente válido, líneas JSON con cantidad > 0; filtros con valores por defecto", () => {
    const ok = quoteSchema.parse({ client_id: ID, notes: "", lines: JSON.stringify([{ service_id: ID, quantity: "1,5" }]) });
    expect(ok).toEqual({ client_id: ID, notes: null, lines: [{ service_id: ID, quantity: 1.5 }] });
    expect(quoteSchema.parse({ client_id: ID, notes: "", lines: "" }).lines).toEqual([]);
    for (const lines of ["no-json", JSON.stringify([{ service_id: ID, quantity: "0" }]), JSON.stringify([{ service_id: "x", quantity: "1" }])]) {
      expect(quoteSchema.safeParse({ client_id: ID, notes: "", lines }).success).toBe(false);
    }
    expect(quoteSchema.safeParse({ client_id: "x", notes: "", lines: "[]" }).success).toBe(false);
    expect(parseServiceFilters({})).toEqual({ status: "active" });
    expect(parseServiceFilters({ status: "inactive" })).toEqual({ status: "inactive" });
    expect(parseQuoteFilters({ status: "sent", client: ID })).toEqual({ status: "sent", client: ID });
    expect(parseQuoteFilters({ status: "x", client: "'; drop" })).toEqual({ status: "all", client: "all" });
  });
});

describe("#49 · errores de BD en español (criterio 4)", () => {
  const msg = (code: string, message: string) => billingErrorMessage({ code, message }, "FALLBACK");

  it("traduce cada prefijo de #49/#56 y nunca muestra el texto técnico", () => {
    expect(msg("42501", "permission denied for function send_quote")).toBe(BILLING_ERRORS.forbidden);
    expect(msg("42501", "RN-06: no se permite borrar ni vaciar quotes")).toBe(BILLING_ERRORS.noDelete);
    expect(msg("P0002", "El servicio no existe")).toBe(BILLING_ERRORS.serviceNotFound);
    expect(msg("P0002", "El presupuesto no existe")).toBe(BILLING_ERRORS.quoteNotFound);
    expect(msg("23514", "QUOTE_NO_LINES: sin líneas")).toBe(BILLING_ERRORS.noLines);
    expect(msg("23514", "QUOTE_NOT_DRAFT: x")).toBe(BILLING_ERRORS.notDraft);
    expect(msg("23514", "QUOTE_TRANSITION: x")).toBe(BILLING_ERRORS.transition);
    expect(msg("23514", "QUOTE_LOCKED: x")).toBe(BILLING_ERRORS.locked);
    expect(msg("23514", "QUOTE_CLIENT_MISMATCH: x")).toBe(BILLING_ERRORS.clientMismatch);
    expect(msg("23514", "SERVICE_INACTIVE: x")).toBe(BILLING_ERRORS.serviceInactive);
    expect(msg("XX000", "internal error at line 3")).toBe("FALLBACK");
    expect(billingErrorMessage(null, "FALLBACK")).toBe("FALLBACK");
    expect(BILLING_ERRORS.noLines).toMatch(/Añade al menos una línea/);
  });
});

describe("#49 · resumen del registro (criterio 6)", () => {
  const name = () => null;
  it("resume servicios y presupuestos sin volcar el JSON", () => {
    expect(summarizeActivity("create", "service", { name: "Revisión", unit_price_cents: 4550, vat_rate: 21 }, name)).toBe("45,50 € · IVA 21 %");
    expect(summarizeActivity("update", "service", { name: "R", unit_price_cents: 1, vat_rate: 10 }, name)).toBe("Cambios: precio, IVA");
    expect(summarizeActivity("create", "quote", { code: "PRE-0001", client_id: ID, lines: 1 }, name)).toBe("1 línea");
    expect(summarizeActivity("update", "quote", { code: "PRE-0001", lines: 3 }, name)).toBe("3 líneas");
    expect(summarizeActivity("reject", "quote", { code: "PRE-0001", from_status: "sent" }, name)).toBe("Estado anterior: Enviado");
    expect(summarizeActivity("accept", "quote", { code: "PRE-0001", work_order_code: "OT-0099" }, name)).toBe("Orden OT-0099 creada");
    expect(summarizeActivity("create", "quote", { code: "PRE-0001", secret: "x" }, name)).toBeNull();
  });
});

describe("#49 · pestañas de Actividad (criterio 1)", () => {
  it("marca solo la pestaña actual con aria-current", () => {
    render(<ActivityTabs current="services" />);
    expect(screen.getByRole("link", { name: "Servicios" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Registro" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("link", { name: "Presupuestos" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("link", { name: "Registro" }).getAttribute("href")).toBe("/activity");
  });
});
