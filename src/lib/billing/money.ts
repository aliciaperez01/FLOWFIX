/*
 * Importes de servicios y presupuestos (#49). Una sola fórmula, la misma que la
 * BD (DATABASE §3, quote_lines): base de línea = round(cantidad × precio en
 * céntimos); IVA de línea = round(base × IVA % / 100); totales = suma de líneas.
 * Todo en céntimos enteros: la cantidad (2 decimales) y el IVA (2 decimales) se
 * escalan a enteros para que no haya errores de coma flotante. Funciones puras
 * (cliente y servidor).
 */

export type BillingLineInput = {
  quantity: number;
  unit_price_cents: number;
  vat_rate: number;
};

export type BillingAmounts = { base_cents: number; vat_cents: number; total_cents: number };

/* round() de PostgreSQL sobre numeric: mitades lejos del cero (aquí todo es ≥ 0). */
function roundDiv(numerator: number, divisor: number): number {
  const sign = numerator < 0 ? -1 : 1;
  return sign * Math.floor((Math.abs(numerator) + divisor / 2) / divisor);
}

export function lineAmounts(line: BillingLineInput): BillingAmounts {
  const quantityHundredths = Math.round(line.quantity * 100);
  const vatHundredths = Math.round(line.vat_rate * 100);
  const base = roundDiv(quantityHundredths * line.unit_price_cents, 100);
  const vat = roundDiv(base * vatHundredths, 10000);
  return { base_cents: base, vat_cents: vat, total_cents: base + vat };
}

export function totalAmounts(lines: readonly BillingLineInput[]): BillingAmounts {
  return lines.reduce<BillingAmounts>(
    (sum, line) => {
      const amounts = lineAmounts(line);
      return {
        base_cents: sum.base_cents + amounts.base_cents,
        vat_cents: sum.vat_cents + amounts.vat_cents,
        total_cents: sum.total_cents + amounts.total_cents,
      };
    },
    { base_cents: 0, vat_cents: 0, total_cents: 0 },
  );
}

/*
 * Recargo de fin de semana (RN-10, F-PRE-5). Única constante en código; en la BD,
 * weekend_surcharge_rate(). Orden programada en sábado o domingo (Europe/Madrid):
 * recargo = round(base × 25 / 100) y su IVA = round(IVA × 25 / 100), sobre los
 * totales de las líneas (misma fórmula que earnings_series).
 */
export const WEEKEND_SURCHARGE_RATE = 25;

const MADRID_WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Madrid", weekday: "short" });

/* ¿`scheduled_start` (ISO) cae en sábado o domingo en Europe/Madrid? Sin fecha → false. */
export function isWeekendOrder(scheduledStart: string | null | undefined): boolean {
  if (!scheduledStart) return false;
  const ms = new Date(scheduledStart).getTime();
  if (Number.isNaN(ms)) return false;
  const weekday = MADRID_WEEKDAY.format(ms);
  return weekday === "Sat" || weekday === "Sun";
}

/* Recargo de unos totales (siempre calculado: la vista decide si aplica). */
export function weekendSurchargeAmounts(amounts: BillingAmounts): BillingAmounts {
  const base = roundDiv(amounts.base_cents * WEEKEND_SURCHARGE_RATE, 100);
  const vat = roundDiv(amounts.vat_cents * WEEKEND_SURCHARGE_RATE, 100);
  return { base_cents: base, vat_cents: vat, total_cents: base + vat };
}

export type OrderAmounts = {
  /* Suma de las líneas de servicio. */
  lines: BillingAmounts;
  /* Recargo de fin de semana; null si la orden no es de fin de semana. */
  surcharge: BillingAmounts | null;
  /* Líneas + recargo. */
  total: BillingAmounts;
};

/* Importe de una orden: líneas + recargo de fin de semana (RN-10). */
export function orderAmounts(lines: readonly BillingLineInput[], scheduledStart: string | null | undefined): OrderAmounts {
  const linesTotal = totalAmounts(lines);
  if (!isWeekendOrder(scheduledStart)) return { lines: linesTotal, surcharge: null, total: linesTotal };
  const surcharge = weekendSurchargeAmounts(linesTotal);
  return {
    lines: linesTotal,
    surcharge,
    total: {
      base_cents: linesTotal.base_cents + surcharge.base_cents,
      vat_cents: linesTotal.vat_cents + surcharge.vat_cents,
      total_cents: linesTotal.total_cents + surcharge.total_cents,
    },
  };
}

const EUR = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", useGrouping: "always" });
const PERCENT = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
const QUANTITY = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2, useGrouping: "always" });

/* 1250 → «12,50 €». En la interfaz va con `tabular-nums`. */
export function formatMoney(cents: number): string {
  return EUR.format(cents / 100);
}

/* 21 → «21 %»; 10.5 → «10,5 %» (espacio de no separación: la cifra no se parte del signo). */
export function formatVat(rate: number): string {
  return `${PERCENT.format(rate)}\u00a0%`;
}

export function formatQuantity(quantity: number): string {
  return QUANTITY.format(quantity);
}

/*
 * Euros escritos en la interfaz («12,5», «12.50», «1200») → céntimos.
 * Hasta 2 decimales y 9.999.999,99 €; null si no es válido.
 */
const EUROS_PATTERN = /^(\d{1,7})(?:[.,](\d{1,2}))?$/;

export function eurosToCents(value: string): number | null {
  const match = EUROS_PATTERN.exec(value.trim());
  if (!match) return null;
  const decimals = (match[2] ?? "").padEnd(2, "0");
  return Number(match[1]) * 100 + Number(decimals);
}

/* Céntimos → valor del campo de euros («12,50»). */
export function centsToEurosInput(cents: number): string {
  const euros = Math.trunc(cents / 100);
  const rest = String(Math.abs(cents % 100)).padStart(2, "0");
  return `${euros},${rest}`;
}

/* Cantidad o IVA escritos con coma o punto («1,5») → número con hasta 2 decimales; null si no es válido. */
const DECIMAL_PATTERN = /^(\d{1,8})(?:[.,](\d{1,2}))?$/;

export function parseDecimal(value: string): number | null {
  const match = DECIMAL_PATTERN.exec(value.trim());
  if (!match) return null;
  return Number(`${match[1]}.${match[2] ?? "0"}`);
}

/* Número → valor del campo («1,5»). */
export function decimalToInput(value: number): string {
  return String(value).replace(".", ",");
}
