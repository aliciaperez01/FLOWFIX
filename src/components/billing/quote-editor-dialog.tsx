"use client";

import { useActionState, useId, useState, type FormEvent } from "react";
import { Pencil, Plus } from "lucide-react";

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
import { saveQuoteAction, type QuoteFormState } from "@/lib/billing/actions";
import type { BillingClientOption, QuoteRow, ServiceRow } from "@/lib/billing/queries";
import { FormAlert, FormField, fieldA11y } from "./form-field";
import {
  LINES_ALERT,
  LinesEditor,
  computeLines,
  editorLinesFrom,
  firstInvalidField,
  linesPayload,
  type EditorLine,
} from "./lines-editor";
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

function QuoteForm({ quote, clients, services, onSuccess }: Props & { onSuccess: () => void }) {
  const announce = useAnnounce();
  const [lines, setLines] = useState<EditorLine[]>(() => editorLinesFrom(quote?.lines, Boolean(quote)));
  const [showLineErrors, setShowLineErrors] = useState(false);
  const [state, formAction, pending] = useActionState(
    async (prev: QuoteFormState, formData: FormData) => {
      const result = await saveQuoteAction(prev, formData);
      if (result.status === "success") {
        announce(result.message ?? "");
        onSuccess();
      } else if (result.fieldErrors.lines) {
        setShowLineErrors(true);
      }
      return result;
    },
    initialState,
  );

  const prefix = `quote-${quote?.id ?? "new"}`;
  const uid = useId();
  const errors = state.fieldErrors;
  const clientValue = state.values.client_id ?? quote?.client_id ?? "";
  const notesValue = state.values.notes ?? quote?.notes ?? "";
  const byId = new Map(services.map((service) => [service.id, service]));
  /* Clientes activos (RN-01) y, al editar, el actual aunque esté desactivado. */
  const clientOptions = clients.filter((client) => client.is_active || client.id === quote?.client_id);
  const { totals } = computeLines(lines, byId);
  const hasInactive = lines.some((line) => byId.get(line.service_id)?.is_active === false);
  const lineAlert = showLineErrors && firstInvalidField(lines, uid) ? LINES_ALERT : null;

  /* Validación de UX: frena el envío y lleva el foco a la primera línea con error (el servidor valida de nuevo). */
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const invalid = firstInvalidField(lines, uid);
    if (!invalid) return;
    event.preventDefault();
    setShowLineErrors(true);
    document.getElementById(invalid)?.focus();
  };

  return (
    <form action={formAction} onSubmit={onSubmit} className="flex flex-col gap-4">
      {quote ? <input type="hidden" name="id" value={quote.id} /> : null}
      <input type="hidden" name="lines" value={linesPayload(lines)} />
      <FormAlert message={lineAlert ?? (state.status === "error" ? state.message : null)} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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

      <LinesEditor
        uid={uid}
        lines={lines}
        setLines={setLines}
        services={services}
        showErrors={showLineErrors}
        error={errors.lines}
        emptyText="Sin líneas. Puedes guardar el borrador, pero para enviarlo necesita al menos una."
      />


      <TotalsList amounts={totals} />

      <DialogFooter>
        <Button type="submit" disabled={pending || hasInactive} aria-disabled={pending || hasInactive || undefined}>
          {pending ? "Guardando…" : quote ? "Guardar borrador" : "Crear borrador"}
        </Button>
      </DialogFooter>
    </form>
  );
}
