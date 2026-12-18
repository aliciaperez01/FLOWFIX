"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { ArrowRight, Check, Send, X } from "lucide-react";

import { useAnnounce } from "@/components/flow/action-announcer";
import { PRIORITY_LABEL } from "@/components/flow/priority";
import { SELECT_CLASS } from "@/components/work-orders/field-styles";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  acceptQuoteAction,
  changeQuoteStatusAction,
  type AcceptQuoteState,
  type BillingActionState,
} from "@/lib/billing/actions";
import type { QuoteRow } from "@/lib/billing/queries";
import type { WorkOrderField } from "@/lib/validation/work-orders";
import { WORK_ORDER_PRIORITIES, WORK_ORDER_TYPES, WORK_ORDER_TYPE_LABEL } from "@/types/work-order";
import { FormAlert, FormField, fieldA11y } from "./form-field";

export type CreatedOrder = { id: string; code: string };

type QuoteRef = Pick<QuoteRow, "id" | "code" | "client_name">;

const statusInitial: BillingActionState = { status: "idle", message: null };

const INTENT = {
  send: {
    trigger: "Enviar",
    icon: Send,
    title: "¿Enviar este presupuesto?",
    body: (code: string) => `${code} pasará a «Enviado» y ya no se podrá editar. Después podrás aceptarlo o rechazarlo.`,
    confirm: "Enviar",
    variant: "default" as const,
  },
  reject: {
    trigger: "Rechazar",
    icon: X,
    title: "¿Rechazar este presupuesto?",
    body: (code: string) => `${code} quedará «Rechazado». Es un estado final: no se podrá editar ni aceptar.`,
    confirm: "Rechazar",
    variant: "destructive" as const,
  },
};

/* Enviar (draft → sent) o rechazar (draft|sent → rejected), con confirmación (F-PRE-2). */
export function QuoteStatusDialog({ quote, intent }: { quote: QuoteRef; intent: "send" | "reject" }) {
  const [open, setOpen] = useState(false);
  const config = INTENT[intent];
  const Icon = config.icon;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={intent === "send" ? "default" : "destructive"} size="sm">
          <Icon aria-hidden="true" />
          {config.trigger}
          <span className="sr-only"> {quote.code}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{config.title}</DialogTitle>
          <DialogDescription>{config.body(quote.code)}</DialogDescription>
        </DialogHeader>
        <StatusForm quote={quote} intent={intent} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function StatusForm({
  quote,
  intent,
  onSuccess,
}: {
  quote: QuoteRef;
  intent: "send" | "reject";
  onSuccess: () => void;
}) {
  const announce = useAnnounce();
  const [state, formAction, pending] = useActionState(
    async (prev: BillingActionState, formData: FormData) => {
      const result = await changeQuoteStatusAction(prev, formData);
      if (result.status === "success") {
        announce(result.message ?? "");
        onSuccess();
      }
      return result;
    },
    statusInitial,
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={quote.id} />
      <input type="hidden" name="intent" value={intent} />
      <FormAlert message={state.status === "error" ? state.message : null} />
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            Cancelar
          </Button>
        </DialogClose>
        <Button type="submit" variant={INTENT[intent].variant} disabled={pending} aria-disabled={pending || undefined}>
          {pending ? "Guardando…" : INTENT[intent].confirm}
        </Button>
      </DialogFooter>
    </form>
  );
}

const acceptInitial: AcceptQuoteState = { status: "idle", message: null, fieldErrors: {}, values: {} };

/*
 * Aceptar (F-PRE-3): pide título, tipo, prioridad y fechas opcionales y crea la
 * orden con las líneas copiadas. Tras el éxito el diálogo muestra el enlace a la orden.
 */
export function AcceptQuoteDialog({ quote, onAccepted }: { quote: QuoteRef; onAccepted?: (order: CreatedOrder) => void }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Check aria-hidden="true" />
          Aceptar<span className="sr-only"> {quote.code}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Aceptar {quote.code}</DialogTitle>
          <DialogDescription>
            Se creará una orden pendiente (sin técnico) para {quote.client_name} con las líneas del presupuesto. Los
            campos marcados con * son obligatorios.
          </DialogDescription>
        </DialogHeader>
        <AcceptForm quote={quote} onAccepted={onAccepted} />
      </DialogContent>
    </Dialog>
  );
}

function AcceptForm({ quote, onAccepted }: { quote: QuoteRef; onAccepted?: (order: CreatedOrder) => void }) {
  const announce = useAnnounce();
  const [state, formAction, pending] = useActionState(
    async (prev: AcceptQuoteState, formData: FormData) => {
      const result = await acceptQuoteAction(prev, formData);
      if (result.status === "success") {
        announce(result.message ?? "");
        if (result.workOrder) onAccepted?.(result.workOrder);
      }
      return result;
    },
    acceptInitial,
  );

  if (state.status === "success" && state.workOrder) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="text-sm text-ok-fg">
          {state.message}
        </p>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="ghost">
              Cerrar
            </Button>
          </DialogClose>
          <Button asChild>
            <Link href={`/work-orders/${state.workOrder.id}`}>
              Ver orden {state.workOrder.code}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </DialogFooter>
      </div>
    );
  }

  const prefix = `accept-${quote.id}`;
  const idOf = (name: WorkOrderField) => `${prefix}-${name}`;
  const errors = state.fieldErrors;
  const value = (name: WorkOrderField, fallback = "") => state.values[name] ?? fallback;

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={quote.id} />
      <FormAlert message={state.status === "error" ? state.message : null} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField id={idOf("title")} label="Título de la orden" required wide error={errors.title}>
          <Input
            key={`title-${value("title")}`}
            {...fieldA11y(idOf("title"), errors.title)}
            name="title"
            required
            maxLength={200}
            defaultValue={value("title")}
          />
        </FormField>
        <FormField id={idOf("type")} label="Tipo" required error={errors.type}>
          <select
            key={`type-${value("type")}`}
            {...fieldA11y(idOf("type"), errors.type)}
            name="type"
            required
            className={SELECT_CLASS}
            defaultValue={value("type")}
          >
            <option value="">Elige un tipo</option>
            {WORK_ORDER_TYPES.map((type) => (
              <option key={type} value={type}>
                {WORK_ORDER_TYPE_LABEL[type]}
              </option>
            ))}
          </select>
        </FormField>
        <FormField id={idOf("priority")} label="Prioridad" required error={errors.priority}>
          <select
            key={`priority-${value("priority", "medium")}`}
            {...fieldA11y(idOf("priority"), errors.priority)}
            name="priority"
            required
            className={SELECT_CLASS}
            defaultValue={value("priority", "medium")}
          >
            {WORK_ORDER_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {PRIORITY_LABEL[priority]}
              </option>
            ))}
          </select>
        </FormField>
        <FormField id={idOf("scheduled_start")} label="Inicio planificado" error={errors.scheduled_start}>
          <Input
            key={`start-${value("scheduled_start")}`}
            {...fieldA11y(idOf("scheduled_start"), errors.scheduled_start)}
            name="scheduled_start"
            type="datetime-local"
            defaultValue={value("scheduled_start")}
          />
        </FormField>
        <FormField id={idOf("scheduled_end")} label="Fin planificado" error={errors.scheduled_end}>
          <Input
            key={`end-${value("scheduled_end")}`}
            {...fieldA11y(idOf("scheduled_end"), errors.scheduled_end)}
            name="scheduled_end"
            type="datetime-local"
            defaultValue={value("scheduled_end")}
          />
        </FormField>
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            Cancelar
          </Button>
        </DialogClose>
        <Button type="submit" disabled={pending} aria-disabled={pending || undefined}>
          {pending ? "Creando orden…" : "Aceptar y crear orden"}
        </Button>
      </DialogFooter>
    </form>
  );
}
