"use client";

import { useActionState, useState } from "react";
import { AlertCircle, Ban } from "lucide-react";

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
import { cancelWorkOrderAction, type WorkOrderActionState } from "@/lib/work-orders/actions";
import type { WorkOrderRow } from "@/lib/work-orders/queries";

const initialState: WorkOrderActionState = { status: "idle", message: null };

type CancelOrder = Pick<WorkOrderRow, "id" | "code" | "title">;

/* Cancelar con confirmación (F-OT-1). Estado final; nunca borra (RN-06). */
export function WorkOrderCancelDialog({ order }: { order: CancelOrder }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="destructive" size="sm">
          <Ban aria-hidden="true" />
          Cancelar<span className="sr-only"> orden {order.code}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>¿Cancelar la orden {order.code}?</DialogTitle>
          <DialogDescription>
            «{order.title}» quedará cancelada y ya no se podrá modificar. Se conserva con su historial.
          </DialogDescription>
        </DialogHeader>
        <CancelForm order={order} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function CancelForm({ order, onSuccess }: { order: CancelOrder; onSuccess: () => void }) {
  const announce = useAnnounce();
  const [state, formAction, pending] = useActionState(
    async (prev: WorkOrderActionState, formData: FormData) => {
      const result = await cancelWorkOrderAction(prev, formData);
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
          <Button type="button" variant="ghost">
            Volver
          </Button>
        </DialogClose>
        <Button type="submit" variant="destructive" disabled={pending} aria-disabled={pending || undefined}>
          {pending ? "Cancelando…" : "Cancelar orden"}
        </Button>
      </DialogFooter>
    </form>
  );
}
