"use client";

import { useActionState, useRef, useState, type RefObject } from "react";
import { AlertCircle, Play } from "lucide-react";

import { useAnnounce } from "@/components/flow/action-announcer";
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
import { startWorkOrderAction, type WorkOrderActionState } from "@/lib/work-orders/actions";

const initialState: WorkOrderActionState = { status: "idle", message: null };

type StartOrder = { id: string; code: string; title: string };

/*
 * Iniciar con confirmación (F-OT-5): `assigned → in_progress`. Botón grande para campo; `compact`, para las filas del panel de escritorio.
 * `focusAfterStart`: destino del foco al iniciar, si el botón desaparece con su fila.
 */
export function WorkOrderStartDialog({
  order,
  compact = false,
  focusAfterStart,
}: {
  order: StartOrder;
  compact?: boolean;
  focusAfterStart?: RefObject<HTMLElement | null>;
}) {
  const [open, setOpen] = useState(false);
  const started = useRef(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {compact ? (
          <Button size="sm">
            <Play aria-hidden="true" />
            Iniciar<span className="sr-only"> {order.code}</span>
          </Button>
        ) : (
          <Button size="lg" className="h-12 w-full text-base sm:w-auto">
            <Play aria-hidden="true" />
            Iniciar orden
          </Button>
        )}
      </DialogTrigger>
      <DialogContent
        onCloseAutoFocus={(event) => {
          if (!started.current || !focusAfterStart?.current) return;
          event.preventDefault();
          focusAfterStart.current.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>¿Iniciar la orden {order.code}?</DialogTitle>
          <DialogDescription>
            «{order.title}» pasará a «En curso» y se registrará la hora de inicio.
          </DialogDescription>
        </DialogHeader>
        <StartForm
          order={order}
          onSuccess={() => {
            started.current = true;
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function StartForm({ order, onSuccess }: { order: StartOrder; onSuccess: () => void }) {
  const announce = useAnnounce();
  const [state, formAction, pending] = useActionState(
    async (prev: WorkOrderActionState, formData: FormData) => {
      const result = await startWorkOrderAction(prev, formData);
      if (result.status === "success") {
        announce(result.message ?? "");
        onSuccess();
      }
      return result;
    },
    initialState,
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={order.id} />
      {state.status === "error" && state.message ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-sm border border-err-fg bg-panel px-3 py-2.5 text-sm text-err-fg"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{state.message}</span>
        </p>
      ) : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="ghost" size="lg" className="h-12 sm:h-10">
            Volver
          </Button>
        </DialogClose>
        <Button
          type="submit"
          size="lg"
          className="h-12 sm:h-10"
          disabled={pending}
          aria-disabled={pending || undefined}
        >
          {pending ? "Iniciando…" : "Iniciar"}
        </Button>
      </DialogFooter>
    </form>
  );
}
