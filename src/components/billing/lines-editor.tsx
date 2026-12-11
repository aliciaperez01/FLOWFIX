"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { AlertCircle, AlertTriangle, Plus, Trash2 } from "lucide-react";

import { SELECT_CLASS } from "@/components/work-orders/field-styles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  decimalToInput,
  formatMoney,
  formatVat,
  lineAmounts,
  parseDecimal,
  totalAmounts,
  type BillingAmounts,
  type BillingLineInput,
} from "@/lib/billing/money";
import type { QuoteLineRow, ServiceRow } from "@/lib/billing/queries";
import { MAX_QUOTE_LINES } from "@/lib/billing/validation";

/*
 * Editor de líneas de servicio compartido por el presupuesto (F-PRE-1) y la
 * orden (F-OT-7). Solo UX: el servidor valida de nuevo y la BD copia nombre,
 * precio e IVA del catálogo al guardar (RN-08).
 * `keepPrices` (solo la orden): las líneas ya guardadas que conservan su
 * servicio mantienen su precio congelado aunque el catálogo cambie o el
 * servicio esté desactivado; se envían con su `id` y la BD las respeta.
 */

/* Aviso general cuando el envío se frena por líneas incompletas. */
export const LINES_ALERT = "Revisa las líneas marcadas: cada una necesita un servicio y una cantidad mayor que 0.";

export type EditorLine = { key: string; service_id: string; quantity: string; saved?: QuoteLineRow };
export type LineIssues = { service?: string; quantity?: string };

let lineSeq = 0;
const newKey = () => `line-${++lineSeq}`;

export const emptyLine = (): EditorLine => ({ key: newKey(), service_id: "", quantity: "1" });

export function editorLinesFrom(rows: readonly QuoteLineRow[] | undefined, emptyWhenNone = false): EditorLine[] {
  if (!rows || rows.length === 0) return emptyWhenNone ? [] : [emptyLine()];
  return rows.map((line) => ({
    key: newKey(),
    service_id: line.service_id,
    quantity: decimalToInput(line.quantity),
    saved: line,
  }));
}

/* Mismas reglas que el esquema del servidor: servicio elegido y cantidad > 0 con hasta 2 decimales. */
export function lineIssues(line: EditorLine): LineIssues {
  const issues: LineIssues = {};
  if (line.service_id === "") issues.service = "Elige un servicio";
  const quantity = parseDecimal(line.quantity);
  if (quantity === null || quantity <= 0) issues.quantity = "Cantidad mayor que 0";
  return issues;
}

/* Línea guardada que conserva su precio: solo con keepPrices y si no ha cambiado de servicio. */
export function frozenLine(line: EditorLine, keepPrices: boolean): QuoteLineRow | null {
  return keepPrices && line.saved && line.saved.service_id === line.service_id ? line.saved : null;
}

export function linesPayload(lines: readonly EditorLine[], keepPrices = false): string {
  return JSON.stringify(
    lines.map((line) => {
      const frozen = frozenLine(line, keepPrices);
      return { ...(frozen ? { id: frozen.id } : {}), service_id: line.service_id, quantity: line.quantity.trim() };
    }),
  );
}

/* Líneas con un servicio desactivado que impiden guardar (las congeladas no cuentan). */
export function hasBlockingInactive(lines: readonly EditorLine[], byId: Map<string, ServiceRow>, keepPrices = false) {
  return lines.some((line) => byId.get(line.service_id)?.is_active === false && !frozenLine(line, keepPrices));
}

/* Importe que se guardará: precio congelado o catálogo actual × cantidad (null si la línea no es válida). */
export function computeLines(lines: readonly EditorLine[], byId: Map<string, ServiceRow>, keepPrices = false) {
  const computed = lines.map((line) => {
    const quantity = parseDecimal(line.quantity);
    if (quantity === null || quantity <= 0) return null;
    const frozen = frozenLine(line, keepPrices);
    if (frozen) return { quantity, unit_price_cents: frozen.unit_price_cents, vat_rate: frozen.vat_rate };
    const service = byId.get(line.service_id);
    if (!service) return null;
    return { quantity, unit_price_cents: service.unit_price_cents, vat_rate: service.vat_rate };
  });
  const totals: BillingAmounts = totalAmounts(computed.filter((line): line is BillingLineInput => line !== null));
  return { computed, totals };
}

export const lineFieldId = (uid: string, key: string, field: "service" | "quantity") => `${uid}-${field}-${key}`;

/*
 * Primer campo con error tras un intento de envío (o null). Así el formulario
 * puede frenar el envío y llevar el foco a la línea concreta.
 */
export function firstInvalidField(lines: readonly EditorLine[], uid: string): string | null {
  for (const line of lines) {
    const issues = lineIssues(line);
    if (issues.service) return lineFieldId(uid, line.key, "service");
    if (issues.quantity) return lineFieldId(uid, line.key, "quantity");
  }
  return null;
}

function LineError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} className="flex items-start gap-1.5 text-xs text-err-fg">
      <AlertCircle aria-hidden="true" className="mt-px size-3.5 shrink-0" />
      {message}
    </p>
  );
}

export function LinesEditor({
  uid,
  lines,
  setLines,
  services,
  showErrors,
  error,
  emptyText,
  keepPrices = false,
}: {
  uid: string;
  lines: EditorLine[];
  setLines: Dispatch<SetStateAction<EditorLine[]>>;
  /* Catálogo completo: los activos se ofrecen; los inactivos solo si ya están en una línea. */
  services: ServiceRow[];
  /* Errores por línea visibles tras el primer intento de envío. */
  showErrors: boolean;
  /* Error general de las líneas devuelto por el servidor. */
  error?: string;
  emptyText: string;
  keepPrices?: boolean;
}) {
  const [focusKey, setFocusKey] = useState<string | null>(null);
  /* Foco en el selector de la línea recién añadida. */
  useEffect(() => {
    if (focusKey) document.getElementById(lineFieldId(uid, focusKey, "service"))?.focus();
  }, [focusKey, uid]);

  const byId = new Map(services.map((service) => [service.id, service]));
  const { computed } = computeLines(lines, byId, keepPrices);

  const update = (key: string, patch: Partial<EditorLine>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  const addLine = () => {
    const line = emptyLine();
    setLines((current) => [...current, line]);
    setFocusKey(line.key);
  };
  const removeLine = (key: string) => setLines((current) => current.filter((line) => line.key !== key));

  return (
    <fieldset className="flex min-w-0 flex-col gap-2" aria-describedby={error ? `${uid}-lines-error` : undefined}>
      <legend className="mb-2 text-sm font-medium text-text-strong">Líneas</legend>
      {lines.length === 0 ? (
        <p className="rounded-sm px-3 py-4 text-center text-sm text-muted-foreground neo-inset">{emptyText}</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {lines.map((line, index) => {
            const n = index + 1;
            const service = byId.get(line.service_id);
            const amounts = computed[index] ? lineAmounts(computed[index]) : null;
            const serviceId = lineFieldId(uid, line.key, "service");
            const quantityId = lineFieldId(uid, line.key, "quantity");
            const frozen = frozenLine(line, keepPrices);
            /* Desactivado y sin precio congelado: hay que cambiarlo o quitar la línea. */
            const inactive = service?.is_active === false && !frozen;
            const unit = frozen ?? service;
            const issues = showErrors ? lineIssues(line) : {};
            const serviceDescribedBy =
              [issues.service ? `${serviceId}-error` : null, inactive ? `${serviceId}-warn` : null]
                .filter(Boolean)
                .join(" ") || undefined;
            return (
              <li
                key={line.key}
                className="grid gap-x-3 gap-y-2 rounded-sm border border-line bg-panel p-3 sm:grid-cols-[minmax(0,1fr)_6rem_minmax(0,9rem)_auto] sm:items-start"
              >
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor={serviceId} className="text-xs font-medium text-muted-foreground">
                    Servicio <span className="sr-only">de la línea {n}</span>
                  </label>
                  <select
                    id={serviceId}
                    value={line.service_id}
                    onChange={(event) => update(line.key, { service_id: event.target.value })}
                    aria-invalid={inactive || Boolean(issues.service) || undefined}
                    aria-describedby={serviceDescribedBy}
                    className={SELECT_CLASS}
                  >
                    <option value="">Elige un servicio</option>
                    {services
                      .filter((option) => option.is_active || option.id === line.service_id)
                      .map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.is_active ? option.name : `${option.name} (desactivado)`}
                        </option>
                      ))}
                  </select>
                  {issues.service ? <LineError id={`${serviceId}-error`} message={issues.service} /> : null}
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={quantityId} className="text-xs font-medium text-muted-foreground">
                    Cantidad <span className="sr-only">de la línea {n}</span>
                  </label>
                  <Input
                    id={quantityId}
                    inputMode="decimal"
                    autoComplete="off"
                    value={line.quantity}
                    onChange={(event) => update(line.key, { quantity: event.target.value })}
                    aria-invalid={issues.quantity ? true : undefined}
                    aria-describedby={issues.quantity ? `${quantityId}-error` : undefined}
                    className="tabular-nums"
                  />
                  {issues.quantity ? <LineError id={`${quantityId}-error`} message={issues.quantity} /> : null}
                </div>
                <div className="min-w-0 text-sm tabular-nums sm:pt-6 sm:text-right" aria-live="off">
                  {unit ? (
                    <>
                      <p className="text-xs text-muted-foreground">
                        {formatMoney(unit.unit_price_cents)} · IVA {formatVat(unit.vat_rate)}
                        {frozen ? <span className="block">Precio guardado</span> : null}
                      </p>
                      <p className="font-medium text-text-strong">
                        <span className="sr-only">Base de la línea {n}: </span>
                        {amounts ? formatMoney(amounts.base_cents) : "—"}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">Sin servicio</p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => removeLine(line.key)}
                  className="justify-self-end sm:mt-5"
                >
                  <Trash2 aria-hidden="true" />
                  <span className="sr-only">Quitar línea {n}</span>
                </Button>
                {inactive ? (
                  <p id={`${serviceId}-warn`} className="flex items-start gap-1.5 text-xs text-err-fg sm:col-span-4">
                    <AlertTriangle aria-hidden="true" className="mt-px size-3.5 shrink-0" />
                    Este servicio está desactivado: cámbialo o quita la línea para poder guardar.
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
      {error ? (
        <p id={`${uid}-lines-error`} className="text-xs text-err-fg">
          {error}
        </p>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={addLine}
        disabled={lines.length >= MAX_QUOTE_LINES}
      >
        <Plus aria-hidden="true" />
        Añadir línea
      </Button>
    </fieldset>
  );
}
