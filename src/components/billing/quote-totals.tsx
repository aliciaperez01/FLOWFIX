import {
  WEEKEND_SURCHARGE_RATE,
  formatMoney,
  formatQuantity,
  formatVat,
  lineAmounts,
  type BillingAmounts,
} from "@/lib/billing/money";
import type { QuoteLineRow } from "@/lib/billing/queries";

/* Base imponible, IVA y total (cifras tabulares). */
export function TotalsList({ amounts }: { amounts: BillingAmounts }) {
  return (
    <dl className="ml-auto grid w-full max-w-xs grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm tabular-nums">
      <dt className="text-muted-foreground">Base imponible</dt>
      <dd className="text-right text-text-strong">{formatMoney(amounts.base_cents)}</dd>
      <dt className="text-muted-foreground">IVA</dt>
      <dd className="text-right text-text-strong">{formatMoney(amounts.vat_cents)}</dd>
      <dt className="border-t border-line pt-1 font-medium text-text-strong">Total</dt>
      <dd className="border-t border-line pt-1 text-right font-semibold text-text-strong">
        {formatMoney(amounts.total_cents)}
      </dd>
    </dl>
  );
}

/* Rótulo de la línea calculada del recargo (RN-10): «Recargo fin de semana (25 %)». */
export const WEEKEND_SURCHARGE_LABEL = `Recargo fin de semana (${formatVat(WEEKEND_SURCHARGE_RATE)})`;

/*
 * Líneas congeladas de un presupuesto o una orden (solo lectura, RN-08).
 * `surcharge`: recargo de fin de semana de la orden (RN-10), como línea calculada al final.
 */
export function QuoteLinesTable({
  lines,
  label = "Líneas del presupuesto",
  surcharge = null,
}: {
  lines: QuoteLineRow[];
  label?: string;
  surcharge?: BillingAmounts | null;
}) {
  if (lines.length === 0) {
    return <p className="text-sm text-muted-foreground">Sin líneas.</p>;
  }
  /* Desplazable en pantallas estrechas: enfocable para moverlo con teclado. */
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="overflow-x-auto rounded-md border border-line bg-panel outline-none focus-visible:ring-3 focus-visible:ring-accent/55"
    >
      <table className="w-full min-w-[32rem] text-sm tabular-nums">
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr className="border-b border-line text-xs text-muted-foreground">
            <th scope="col" className="px-3 py-2 text-left font-medium">Servicio</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Cantidad</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Precio</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">IVA</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Base</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.id} className="border-b border-line last:border-b-0">
              <th scope="row" className="px-3 py-2 text-left font-normal break-words text-text-strong">
                {line.description}
              </th>
              <td className="px-3 py-2 text-right">{formatQuantity(line.quantity)}</td>
              <td className="px-3 py-2 text-right">{formatMoney(line.unit_price_cents)}</td>
              <td className="px-3 py-2 text-right">{formatVat(line.vat_rate)}</td>
              <td className="px-3 py-2 text-right text-text-strong">{formatMoney(lineAmounts(line).base_cents)}</td>
            </tr>
          ))}
          {surcharge ? (
            <tr className="bg-surface">
              <th scope="row" className="px-3 py-2 text-left font-normal break-words text-text-strong">
                {WEEKEND_SURCHARGE_LABEL}
                <span className="block text-xs text-muted-foreground">
                  Calculado automáticamente · IVA del recargo {formatMoney(surcharge.vat_cents)}
                </span>
              </th>
              <td className="px-3 py-2 text-right text-muted-foreground">
                <span aria-hidden="true">—</span>
                <span className="sr-only">No aplica</span>
              </td>
              <td className="px-3 py-2 text-right text-muted-foreground">
                <span aria-hidden="true">—</span>
                <span className="sr-only">No aplica</span>
              </td>
              <td className="px-3 py-2 text-right text-muted-foreground">
                <span aria-hidden="true">—</span>
                <span className="sr-only">No aplica</span>
              </td>
              <td className="px-3 py-2 text-right text-text-strong">{formatMoney(surcharge.base_cents)}</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
