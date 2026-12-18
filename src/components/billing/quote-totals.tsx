import {
  WEEKEND_SURCHARGE_RATE,
  formatMoney,
  formatQuantity,
  formatVat,
  lineAmounts,
  type BillingAmounts,
} from "@/lib/billing/money";
import type { QuoteLineRow } from "@/lib/billing/queries";
import { cn } from "@/lib/utils";

/* Base imponible, IVA y total (cifras tabulares). Sin sitio para dos columnas, el importe va debajo de su rótulo. */
export function TotalsList({ amounts }: { amounts: BillingAmounts }) {
  return (
    <div className="@container print:[container-type:normal] ml-auto w-full max-w-xs">
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-sm tabular-nums @max-[10rem]:not-print:grid-cols-1">
        <dt className="text-muted-foreground">Base imponible</dt>
        <dd className="text-right text-text-strong">{formatMoney(amounts.base_cents)}</dd>
        <dt className="text-muted-foreground">IVA</dt>
        <dd className="text-right text-text-strong">{formatMoney(amounts.vat_cents)}</dd>
        <dt className="border-t border-line pt-1 font-medium text-text-strong">Total</dt>
        <dd className="border-t border-line pt-1 text-right font-semibold text-text-strong @max-[10rem]:not-print:border-t-0 @max-[10rem]:not-print:pt-0">
          {formatMoney(amounts.total_cents)}
        </dd>
      </dl>
    </div>
  );
}

/* Rótulo de la línea calculada del recargo (RN-10): «Recargo fin de semana (25 %)». */
const WEEKEND_SURCHARGE_LABEL = `Recargo fin de semana (${formatVat(WEEKEND_SURCHARGE_RATE)})`;

/*
 * Si la tabla no cabe en su contenedor (menos de 26rem), cada línea se apila:
 * concepto arriba y, debajo, los datos con su rótulo (§6.5, solo scroll
 * vertical). Al imprimir sale siempre como tabla; sin `container-type`, porque
 * la hoja toma su ancho del contenido.
 */
const STACKED_CELL =
  "@max-[26rem]:not-print:block @max-[26rem]:not-print:p-0 @max-[26rem]:not-print:text-left";

/* Rótulo visible solo con la línea apilada; el lector de pantalla ya lee el de la columna. */
function CellLabel({ children }: { children: string }) {
  return (
    <span aria-hidden="true" className="hidden text-xs text-muted-foreground @max-[26rem]:not-print:block">
      {children}
    </span>
  );
}

/* Dato que no tiene la línea del recargo: apilada, queda solo para lectores de pantalla. */
function EmptyCell() {
  return (
    <td role="cell" className="px-3 py-2 text-right text-muted-foreground @max-[26rem]:not-print:sr-only">
      <span aria-hidden="true">—</span>
      <span className="sr-only">No aplica</span>
    </td>
  );
}

/*
 * Líneas congeladas de un presupuesto o una orden (solo lectura, RN-08).
 * `surcharge`: recargo de fin de semana de la orden (RN-10), como línea calculada al final.
 * Los `role` explícitos conservan la semántica de tabla al cambiar `display`.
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
  const rowClass =
    "@max-[26rem]:not-print:flex @max-[26rem]:not-print:flex-wrap @max-[26rem]:not-print:gap-x-4 @max-[26rem]:not-print:gap-y-1 @max-[26rem]:not-print:px-[min(0.75rem,3vw)] @max-[26rem]:not-print:py-2";
  const nameClass = cn(
    "px-3 py-2 text-left font-normal wrap-anywhere text-text-strong",
    STACKED_CELL,
    "@max-[26rem]:not-print:w-full",
  );
  const amountClass = cn(
    "px-3 py-2 text-right text-text-strong",
    STACKED_CELL,
    "@max-[26rem]:not-print:ml-auto @max-[26rem]:not-print:text-right",
  );
  const cellClass = cn("px-3 py-2 text-right", STACKED_CELL);
  return (
    <div className="@container print:[container-type:normal] relative overflow-hidden rounded-md border border-line bg-panel print:overflow-visible">
      <table role="table" className="w-full text-sm tabular-nums @max-[26rem]:not-print:block">
        <caption className="sr-only">{label}</caption>
        <thead role="rowgroup" className="@max-[26rem]:not-print:sr-only">
          <tr role="row" className="border-b border-line text-xs text-muted-foreground">
            <th role="columnheader" scope="col" className="px-3 py-2 text-left font-medium">Servicio</th>
            <th role="columnheader" scope="col" className="px-3 py-2 text-right font-medium">Cantidad</th>
            <th role="columnheader" scope="col" className="px-3 py-2 text-right font-medium">Precio</th>
            <th role="columnheader" scope="col" className="px-3 py-2 text-right font-medium">IVA</th>
            <th role="columnheader" scope="col" className="px-3 py-2 text-right font-medium">Base</th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="@max-[26rem]:not-print:block">
          {lines.map((line) => (
            <tr key={line.id} role="row" className={cn("border-b border-line last:border-b-0", rowClass)}>
              <th role="rowheader" scope="row" className={nameClass}>
                {line.description}
              </th>
              <td role="cell" className={cellClass}>
                <CellLabel>Cantidad</CellLabel>
                {formatQuantity(line.quantity)}
              </td>
              <td role="cell" className={cellClass}>
                <CellLabel>Precio</CellLabel>
                <span aria-hidden="true" className="hidden @max-[26rem]:not-print:inline">
                  ×{" "}
                </span>
                {formatMoney(line.unit_price_cents)}
              </td>
              <td role="cell" className={cellClass}>
                <CellLabel>IVA</CellLabel>
                {formatVat(line.vat_rate)}
              </td>
              <td role="cell" className={amountClass}>
                <CellLabel>Base</CellLabel>
                {formatMoney(lineAmounts(line).base_cents)}
              </td>
            </tr>
          ))}
          {surcharge ? (
            <tr role="row" className={cn("bg-surface", rowClass)}>
              <th role="rowheader" scope="row" className={nameClass}>
                {WEEKEND_SURCHARGE_LABEL}
                <span className="block text-xs text-muted-foreground">
                  Calculado automáticamente · IVA del recargo {formatMoney(surcharge.vat_cents)}
                </span>
              </th>
              <EmptyCell />
              <EmptyCell />
              <EmptyCell />
              <td role="cell" className={amountClass}>
                <CellLabel>Base</CellLabel>
                {formatMoney(surcharge.base_cents)}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
