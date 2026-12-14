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
import type { WorkOrderRow } from "@/lib/work-orders/queries";
import { AssignableHint, technicianOptionLabel, UnavailableWarning } from "./assignable-notice";
import { SELECT_CLASS } from "./field-styles";
import { useAssignableTechnicians } from "./use-assignable-technicians";

const initialState: WorkOrderActionState = { status: "idle", message: null };
/* Opción inicial (deshabilitada) cuando el técnico actual ya no es asignable. */
const CHOOSE = "choose";

type AssignOrder = Pick<
  WorkOrderRow,
  "id" | "code" | "status" | "technician_id" | "technician_name" | "scheduled_start" | "scheduled_end"
>;

/*
 * Asignar (pending), reasignar o desasignar (assigned) (F-OT-2, SPEC §4).
 * Solo se ofrecen los técnicos asignables en la franja de la orden (RN-01 y
 * RN-09, #64: activos, con turno que la cubre, ≤ 40 h/semana, 2 días libres);
 * sin fecha planificada no se ofrece ninguno. La BD lo vuelve a comprobar.
 * La lista se consulta al abrir el diálogo (el formulario se monta entonces).
 */
export function WorkOrderAssignDialog({ order }: { order: AssignOrder }) {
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
              ? `Ahora la tiene «${order.technician_name ?? "—"}». Elige otro técnico con turno en su franja o déjala sin técnico (vuelve a pendiente).`
              : "Elige un técnico con turno en la franja de la orden. La orden pasará a asignada."}
          </DialogDescription>
        </DialogHeader>
        <AssignForm order={order} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function AssignForm({ order, onSuccess }: { order: AssignOrder; onSuccess: () => void }) {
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
  const hintId = `${selectId}-hint`;
  const warningId = `${selectId}-warning`;
  /* La franja es la de la orden; se excluye la propia orden para no contar sus horas dos veces. */
  const assignable = useAssignableTechnicians({
    scheduled_start: order.scheduled_start ?? "",
    scheduled_end: order.scheduled_end ?? "",
    exclude_order_id: order.id,
    technician_id: isAssigned ? (order.technician_id ?? "") : "",
  });
  const technicians = assignable.data?.status === "ok" ? assignable.data.technicians : [];
  const unavailable = assignable.data?.status === "ok" ? assignable.data.unavailable : null;
  const noDate = assignable.data?.status === "no-date";
  /* El técnico actual ya no cabe en la franja: no se preselecciona nada (ni «Sin técnico»). */
  const currentDropped =
    isAssigned && !assignable.loading && !technicians.some((technician) => technician.id === order.technician_id);
  const [changed, setChanged] = useState(false);
  /* Sin técnicos que ofrecer, o sin elegir aún si el actual ya no cabe, no hay nada que guardar. */
  const cannotSubmit =
    assignable.loading || (!isAssigned && technicians.length === 0) || (currentDropped && !changed);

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
          /* Se vuelve a montar al llegar la lista para tomar el valor por defecto con sus opciones. */
          key={assignable.loading ? "loading" : "ready"}
          id={selectId}
          name="technician_id"
          required={!isAssigned}
          defaultValue={currentDropped ? CHOOSE : isAssigned ? (order.technician_id ?? "") : ""}
          onChange={() => setChanged(true)}
          aria-describedby={[hintId, unavailable ? warningId : null].filter(Boolean).join(" ")}
          className={SELECT_CLASS}
        >
          {currentDropped ? (
            <option value={CHOOSE} disabled>
              Elige otro técnico o «Sin técnico»
            </option>
          ) : null}
          {isAssigned ? (
            <option value="">Sin técnico (pendiente)</option>
          ) : (
            <option value="" disabled>
              {noDate ? "Sin fecha: no hay técnicos que ofrecer" : "Elige un técnico con turno"}
            </option>
          )}
          {technicians.map((technician) => (
            <option key={technician.id} value={technician.id}>
              {technicianOptionLabel(technician)}
            </option>
          ))}
        </select>
        <AssignableHint
          id={hintId}
          loading={assignable.loading}
          data={assignable.data}
          noDate="Esta orden no tiene fecha planificada: edítala e indica el inicio para poder asignarla."
        />
        {isAssigned && unavailable ? (
          <UnavailableWarning id={warningId}>
            {`«${order.technician_name ?? "El técnico actual"}» ya no es asignable en esta franja: ${unavailable}`}
          </UnavailableWarning>
        ) : null}
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            Cancelar
          </Button>
        </DialogClose>
        <Button
          type="submit"
          disabled={pending || cannotSubmit}
          aria-disabled={pending || cannotSubmit || undefined}
        >
          {pending ? "Guardando…" : "Guardar asignación"}
        </Button>
      </DialogFooter>
    </form>
  );
}
