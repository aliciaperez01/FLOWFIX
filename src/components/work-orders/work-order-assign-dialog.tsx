"use client";

import { useActionState, useState } from "react";
import { AlertCircle, UserRound } from "lucide-react";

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
import { Label } from "@/components/ui/label";
import { assignWorkOrderAction, type WorkOrderActionState } from "@/lib/work-orders/actions";
import type { WorkOrderOption, WorkOrderRow } from "@/lib/work-orders/queries";
import { SELECT_CLASS } from "./field-styles";

const initialState: WorkOrderActionState = { status: "idle", message: null };

type AssignOrder = Pick<WorkOrderRow, "id" | "code" | "status" | "technician_id" | "technician_name">;

/*
 * Asignar (pending), reasignar o desasignar (assigned) (F-OT-2, SPEC §4).
 * Solo se ofrecen técnicos activos (RN-01); la BD lo vuelve a comprobar.
 */
export function WorkOrderAssignDialog({
  order,
  technicians,
}: {
  order: AssignOrder;
  technicians: WorkOrderOption[];
}) {
  const [open, setOpen] = useState(false);
  const isAssigned = order.status === "assigned";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <UserRound aria-hidden="true" />
          {isAssigned ? "Reasignar" : "Asignar"}
          <span className="sr-only"> {order.code}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isAssigned ? `Reasignar orden ${order.code}` : `Asignar orden ${order.code}`}</DialogTitle>
          <DialogDescription>
            {isAssigned
              ? `Ahora la tiene «${order.technician_name ?? "—"}». Elige otro técnico activo o déjala sin técnico (vuelve a pendiente).`
              : "Elige un técnico activo. La orden pasará a asignada."}
          </DialogDescription>
        </DialogHeader>
        <AssignForm
          order={order}
          technicians={technicians.filter((technician) => technician.is_active)}
          onSuccess={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function AssignForm({
  order,
  technicians,
  onSuccess,
}: {
  order: AssignOrder;
  technicians: WorkOrderOption[];
  onSuccess: () => void;
}) {
  const announce = useAnnounce();
  const [state, formAction, pending] = useActionState(
    async (prev: WorkOrderActionState, formData: FormData) => {
      const result = await assignWorkOrderAction(prev, formData);
      if (result.status === "success") {
        announce(result.message ?? "");
        onSuccess();
      }
      return result;
    },
    initialState,
  );
  const isAssigned = order.status === "assigned";
  const selectId = `work-order-${order.id}-technician`;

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
      <div className="flex flex-col gap-2">
        <Label htmlFor={selectId}>
          Técnico
          {isAssigned ? null : <span aria-hidden="true">*</span>}
        </Label>
        <select
          id={selectId}
          name="technician_id"
          required={!isAssigned}
          defaultValue={isAssigned ? (order.technician_id ?? "") : ""}
          className={SELECT_CLASS}
        >
          {isAssigned ? (
            <option value="">Sin técnico (pendiente)</option>
          ) : (
            <option value="" disabled>
              Elige un técnico activo
            </option>
          )}
          {technicians.map((technician) => (
            <option key={technician.id} value={technician.id}>
              {technician.name}
            </option>
          ))}
        </select>
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            Cancelar
          </Button>
        </DialogClose>
        <Button type="submit" disabled={pending} aria-disabled={pending || undefined}>
          {pending ? "Guardando…" : "Guardar asignación"}
        </Button>
      </DialogFooter>
    </form>
  );
}
