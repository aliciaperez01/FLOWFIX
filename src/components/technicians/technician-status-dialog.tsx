"use client";

import { useActionState, useState } from "react";
import { AlertCircle, Power, RotateCcw } from "lucide-react";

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
import { setTechnicianActiveAction, type TechnicianStatusState } from "@/lib/technicians/actions";
import type { TechnicianRow } from "@/lib/technicians/queries";

const initialState: TechnicianStatusState = { status: "idle", message: null };

type StatusTechnician = Pick<TechnicianRow, "id" | "full_name" | "is_active">;

/* Desactivar o reactivar un técnico con confirmación (F-TEC-2). Nunca borra (RN-06). */
export function TechnicianStatusDialog({ technician }: { technician: StatusTechnician }) {
  const [open, setOpen] = useState(false);
  const deactivate = technician.is_active;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={deactivate ? "destructive" : "outline"} size="sm">
          {deactivate ? <Power aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
          {deactivate ? "Desactivar" : "Reactivar"}
          <span className="sr-only"> {technician.full_name}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{deactivate ? "¿Desactivar este técnico?" : "¿Reactivar este técnico?"}</DialogTitle>
          <DialogDescription>
            {deactivate
              ? `«${technician.full_name}» no podrá recibir asignaciones nuevas. Conserva su acceso y su historial, y puedes reactivarlo cuando quieras.`
              : `«${technician.full_name}» volverá a poder recibir asignaciones.`}
          </DialogDescription>
        </DialogHeader>
        <StatusForm technician={technician} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function StatusForm({ technician, onSuccess }: { technician: StatusTechnician; onSuccess: () => void }) {
  const announce = useAnnounce();
  const [state, formAction, pending] = useActionState(
    async (prev: TechnicianStatusState, formData: FormData) => {
      const result = await setTechnicianActiveAction(prev, formData);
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
      <input type="hidden" name="id" value={technician.id} />
      <input type="hidden" name="active" value={technician.is_active ? "false" : "true"} />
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
            Cancelar
          </Button>
        </DialogClose>
        <Button
          type="submit"
          variant={technician.is_active ? "destructive" : "default"}
          disabled={pending}
          aria-disabled={pending || undefined}
        >
          {pending ? "Guardando…" : technician.is_active ? "Desactivar" : "Reactivar"}
        </Button>
      </DialogFooter>
    </form>
  );
}
