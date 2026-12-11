"use client";

import { useActionState, useId, useState, type FormEvent } from "react";
import { Pencil } from "lucide-react";

import { useAnnounce } from "@/components/flow/action-announcer";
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
import { setWorkOrderLinesAction, type WorkOrderLinesState } from "@/lib/billing/actions";
import type { QuoteLineRow, ServiceRow } from "@/lib/billing/queries";
import { FormAlert } from "./form-field";
import {
  LINES_ALERT,
  LinesEditor,
  computeLines,
  editorLinesFrom,
  firstInvalidField,
  hasBlockingInactive,
  linesPayload,
  type EditorLine,
} from "./lines-editor";
import { TotalsList } from "./quote-totals";

const initialState: WorkOrderLinesState = { status: "idle", message: null, fieldErrors: {}, values: {} };

type Props = { orderId: string; orderCode: string; lines: QuoteLineRow[]; services: ServiceRow[] };

/*
 * Editar las líneas de servicio de una orden abierta (F-OT-7) con el mismo
 * editor que el presupuesto. Las líneas ya guardadas que mantienen su servicio
 * conservan su precio congelado, aunque el servicio esté desactivado; las
 * nuevas (o con otro servicio) toman el precio actual del catálogo (RN-08).
 */
export function WorkOrderLinesDialog(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="self-start">
          <Pencil aria-hidden="true" />
          Editar servicios<span className="sr-only"> de la orden {props.orderCode}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Servicios de la orden {props.orderCode}</DialogTitle>
          <DialogDescription>
            Las líneas guardadas conservan su precio. Las nuevas toman el precio y el IVA actuales del catálogo; solo se ofrecen servicios activos.
          </DialogDescription>
        </DialogHeader>
        <LinesForm {...props} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function LinesForm({ orderId, lines: rows, services, onSuccess }: Props & { onSuccess: () => void }) {
  const announce = useAnnounce();
  const uid = useId();
  const [lines, setLines] = useState<EditorLine[]>(() => editorLinesFrom(rows, true));
  const [showLineErrors, setShowLineErrors] = useState(false);
  const [state, formAction, pending] = useActionState(
    async (prev: WorkOrderLinesState, formData: FormData) => {
      const result = await setWorkOrderLinesAction(prev, formData);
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

  const byId = new Map(services.map((service) => [service.id, service]));
  const { totals } = computeLines(lines, byId, true);
  const hasInactive = hasBlockingInactive(lines, byId, true);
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
      <input type="hidden" name="id" value={orderId} />
      <input type="hidden" name="lines" value={linesPayload(lines, true)} />
      <FormAlert message={lineAlert ?? (state.status === "error" ? state.message : null)} />

      <LinesEditor
        uid={uid}
        lines={lines}
        setLines={setLines}
        services={services}
        showErrors={showLineErrors}
        error={state.fieldErrors.lines}
        emptyText="Sin líneas. La orden quedará sin importe."
        keepPrices
      />

      <TotalsList amounts={totals} />

      <DialogFooter>
        <Button type="submit" disabled={pending || hasInactive} aria-disabled={pending || hasInactive || undefined}>
          {pending ? "Guardando…" : "Guardar servicios"}
        </Button>
      </DialogFooter>
    </form>
  );
}
