"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { AlertTriangle, Pencil, Plus, Trash2 } from "lucide-react";

import { useAnnounce } from "@/components/flow/action-announcer";
import { SELECT_CLASS, TEXTAREA_CLASS } from "@/components/work-orders/field-styles";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { saveQuoteAction, type QuoteFormState } from "@/lib/billing/actions";
import {
  decimalToInput,
  formatMoney,
  formatVat,
  lineAmounts,
  parseDecimal,
  totalAmounts,
  type BillingLineInput,
} from "@/lib/billing/money";
import type { BillingClientOption, QuoteRow, ServiceRow } from "@/lib/billing/queries";
import { MAX_QUOTE_LINES } from "@/lib/billing/validation";
import { FormAlert, FormField, fieldA11y } from "./form-field";
import { TotalsList } from "./quote-totals";

const initialState: QuoteFormState = { status: "idle", message: null, fieldErrors: {}, values: {} };

type Props = {
  quote?: QuoteRow;
  clients: BillingClientOption[];
  /* Catálogo completo: los activos se ofrecen; los inactivos solo se muestran si ya están en una línea. */
  services: ServiceRow[];
};

/*
 * Alta y edición de un presupuesto en borrador (F-PRE-1). Al guardar, la BD
 * copia el nombre, el precio y el IVA actuales de cada servicio (RN-08), así
 * que el editor calcula con el catálogo actual; los importes del detalle son
 * los congelados.
 */
export function QuoteEditorDialog(props: Props) {
  const [open, setOpen] = useState(false);
  const { quote } = props;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {quote ? (
          <Button variant="ghost" size="sm">
            <Pencil aria-hidden="true" />
            Editar<span className="sr-only"> {quote.code}</span>
          </Button>
        ) : (
          <Button>
            <Plus aria-hidden="true" />
            Nuevo presupuesto
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{quote ? `Editar presupuesto ${quote.code}` : "Nuevo presupuesto"}</DialogTitle>
          <DialogDescription>
            Se guarda como borrador. Precio e IVA se copian del catálogo al guardar. Los campos marcados con * son
            obligatorios.
          </DialogDescription>
        </DialogHeader>
        <QuoteForm {...props} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

type EditorLine = { key: string; service_id: string; quantity: string };

let lineSeq = 0;
const newKey = () => `line-${++lineSeq}`;

function initialLines(quote: QuoteRow | undefined): EditorLine[] {
  if (!quote) return [{ key: newKey(), service_id: "", quantity: "1" }];
  return quote.lines.map((line) => ({
    key: newKey(),
    service_id: line.service_id,
    quantity: decimalToInput(line.quantity),
  }));
}

function QuoteForm({ quote, clients, services, onSuccess }: Props & { onSuccess: () => void }) {
  const announce = useAnnounce();
  const [lines, setLines] = useState<EditorLine[]>(() => initialLines(quote));
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [state, formAction, pending] = useActionState(
    async (prev: QuoteFormState, formData: FormData) => {
      const result = await saveQuoteAction(prev, formData);
      if (result.status === "success") {
        announce(result.message ?? "");
        onSuccess();
      }
      return result;
    },
    initialState,
  );

  const prefix = `quote-${quote?.id ?? "new"}`;
  const uid = useId();
  /* Foco en el selector de la línea recién añadida. */
  useEffect(() => {
    if (focusKey) document.getElementById(`${uid}-service-${focusKey}`)?.focus();
  }, [focusKey, uid]);
  const errors = state.fieldErrors;
  const clientValue = state.values.client_id ?? quote?.client_id ?? "";
  const notesValue = state.values.notes ?? quote?.notes ?? "";
  const byId = new Map(services.map((service) => [service.id, service]));
  /* Clientes activos (RN-01) y, al editar, el actual aunque esté desactivado. */
  const clientOptions = clients.filter((client) => client.is_active || client.id === quote?.client_id);

  /* Importe que se guardará: catálogo actual × cantidad (si la línea es válida). */
  const computed = lines.map((line) => {
    const service = byId.get(line.service_id);
    const quantity = parseDecimal(line.quantity);
    if (!service || quantity === null || quantity <= 0) return null;
    return { quantity, unit_price_cents: service.unit_price_cents, vat_rate: service.vat_rate };
  });
  const totals = totalAmounts(computed.filter((line): line is BillingLineInput => line !== null));
  const hasInactive = lines.some((line) => byId.get(line.service_id)?.is_active === false);

  const update = (key: string, patch: Partial<EditorLine>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  const addLine = () => {
    const key = newKey();
    setLines((current) => [...current, { key, service_id: "", quantity: "1" }]);
    setFocusKey(key);
  };
  const removeLine = (key: string) => setLines((current) => current.filter((line) => line.key !== key));

  const payload = JSON.stringify(
    lines.map((line) => ({ service_id: line.service_id, quantity: line.quantity.trim() })),
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {quote ? <input type="hidden" name="id" value={quote.id} /> : null}
      <input type="hidden" name="lines" value={payload} />
      <FormAlert message={state.status === "error" ? state.message : null} />

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id={`${prefix}-client`} label="Cliente" required wide error={errors.client_id}>
          <select
            key={`client-${clientValue}`}
            {...fieldA11y(`${prefix}-client`, errors.client_id)}
            name="client_id"
            required
            className={SELECT_CLASS}
            defaultValue={clientValue}
          >
            <option value="">Elige un cliente</option>
            {clientOptions.map((client) => (
              <option key={client.id} value={client.id}>
                {client.is_active ? client.name : `${client.name} (desactivado)`}
              </option>
            ))}
          </select>
        </FormField>
        <FormField id={`${prefix}-notes`} label="Notas" wide error={errors.notes}>
          <textarea
            key={`notes-${notesValue}`}
            {...fieldA11y(`${prefix}-notes`, errors.notes)}
            name="notes"
            maxLength={2000}
            className={TEXTAREA_CLASS}
            defaultValue={notesValue}
          />
        </FormField>
      </div>

      <fieldset className="flex min-w-0 flex-col gap-2" aria-describedby={errors.lines ? `${uid}-lines-error` : undefined}>
        <legend className="mb-2 text-sm font-medium text-text-strong">Líneas</legend>
        {lines.length === 0 ? (
          <p className="rounded-sm px-3 py-4 text-center text-sm text-muted-foreground neo-inset">
            Sin líneas. Puedes guardar el borrador, pero para enviarlo necesita al menos una.
          </p>
        ) : (
          <ol className="flex flex-col gap-2">
            {lines.map((line, index) => {
              const n = index + 1;
              const service = byId.get(line.service_id);
              const amounts = computed[index] ? lineAmounts(computed[index]) : null;
              const serviceId = `${uid}-service-${line.key}`;
              const quantityId = `${uid}-quantity-${line.key}`;
              const inactive = service?.is_active === false;
              return (
                <li
                  key={line.key}
                  className="grid gap-x-3 gap-y-2 rounded-sm border border-line bg-panel p-3 sm:grid-cols-[minmax(0,1fr)_6rem_minmax(0,9rem)_auto] sm:items-end"
                >
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <label htmlFor={serviceId} className="text-xs font-medium text-muted-foreground">
                      Servicio <span className="sr-only">de la línea {n}</span>
                    </label>
                    <select
                      id={serviceId}
                      value={line.service_id}
                      onChange={(event) => update(line.key, { service_id: event.target.value })}
                      aria-invalid={inactive || undefined}
                      aria-describedby={inactive ? `${serviceId}-warn` : undefined}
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
                      aria-invalid={line.quantity !== "" && computed[index] === null && Boolean(service) ? true : undefined}
                      className="tabular-nums"
                    />
                  </div>
                  <div className="min-w-0 text-sm tabular-nums sm:text-right" aria-live="off">
                    {service ? (
                      <>
                        <p className="text-xs text-muted-foreground">
                          {formatMoney(service.unit_price_cents)} · IVA {formatVat(service.vat_rate)}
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
                    className="justify-self-end"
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
        {errors.lines ? (
          <p id={`${uid}-lines-error`} className="text-xs text-err-fg">
            {errors.lines}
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

      <TotalsList amounts={totals} />

      <DialogFooter>
        <Button type="submit" disabled={pending || hasInactive} aria-disabled={pending || hasInactive || undefined}>
          {pending ? "Guardando…" : quote ? "Guardar borrador" : "Crear borrador"}
        </Button>
      </DialogFooter>
    </form>
  );
}
