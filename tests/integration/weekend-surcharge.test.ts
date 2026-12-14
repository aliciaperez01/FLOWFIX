// Issue #66 · Recargo de fin de semana en BD (RN-10, DATABASE §3) y RN-07.
// Criterio 1: is_weekend_order / weekend_surcharge_cents = src/lib/billing/money.ts (mismo día y mismo redondeo).
// Criterio 3/5: earnings_series 42501 para no admin; anon sin EXECUTE de las auxiliares.
// earnings_series con recargo: E3 de tests/integration/dashboard.test.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

import { isWeekendOrder, weekendSurchargeAmounts } from "@/lib/billing/money";
import { anonClient, signIn } from "./helpers";

let admin: SupabaseClient;
beforeAll(async () => {
  admin = await signIn("admin@flow.local");
});

describe("#66 · recargo en BD = recargo en TS (criterio 1)", () => {
  it("mismo día de fin de semana (fronteras UTC, verano) y mismo round() para base e IVA", async () => {
    const instants = [
      "2026-12-11T22:59:59Z", "2026-12-11T23:30:00Z", "2026-12-13T22:59:59Z", "2026-12-13T23:30:00Z",
      "2026-07-10T22:30:00Z", "2026-07-12T22:30:00Z", "2026-12-16T10:00:00Z",
    ];
    for (const iso of instants) {
      const { data, error } = await admin.rpc("is_weekend_order", { p_scheduled_start: iso });
      expect(error).toBeNull();
      expect(data, iso).toBe(isWeekendOrder(iso));
    }
    const { data: nullDay } = await admin.rpc("is_weekend_order", { p_scheduled_start: null });
    expect(nullDay).toBe(false);

    for (const cents of [0, 1, 2, 3, 6, 10, 2100, 6666, 12345, 999999]) {
      for (const iso of ["2026-12-11T23:30:00Z", "2026-12-13T23:30:00Z"]) {
        const { data, error } = await admin.rpc("weekend_surcharge_cents", { p_cents: cents, p_scheduled_start: iso });
        expect(error).toBeNull();
        const expected = isWeekendOrder(iso) ? weekendSurchargeAmounts({ base_cents: cents, vat_cents: 0, total_cents: cents }).base_cents : 0;
        expect(Number(data), `${cents} @ ${iso}`).toBe(expected);
      }
    }
  });
});

describe("#66 · RN-07 y permisos (criterios 3 y 5)", () => {
  it("el técnico recibe 42501 en earnings_series; anon no ejecuta las auxiliares del recargo", async () => {
    const tech = await signIn("tecnico1@flow.local");
    const { data, error } = await tech.rpc("earnings_series", { p_from: "2026-12-01T00:00:00Z", p_to: "2026-12-31T00:00:00Z", p_bucket: "week" });
    expect(data).toBeNull();
    expect(error?.code).toBe("42501");

    const anon = anonClient();
    for (const [fn, args] of [
      ["weekend_surcharge_cents", { p_cents: 100, p_scheduled_start: "2026-12-12T10:00:00Z" }],
      ["is_weekend_order", { p_scheduled_start: "2026-12-12T10:00:00Z" }],
      ["earnings_series", { p_from: "2026-12-01T00:00:00Z", p_to: "2026-12-31T00:00:00Z", p_bucket: "week" }],
    ] as const) {
      const res = await anon.rpc(fn, args);
      expect(res.data, fn).toBeNull();
      expect(res.error, fn).not.toBeNull();
    }
  });
});
