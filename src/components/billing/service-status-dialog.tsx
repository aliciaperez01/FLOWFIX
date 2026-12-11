"use client";

import { useActionState, useState } from "react";
import { Power, RotateCcw } from "lucide-react";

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
import { setServiceActiveAction, type BillingActionState } from "@/lib/billing/actions";
import type { ServiceRow } from "@/lib/billing/queries";
import { FormAlert } from "./form-field";

const initialState: BillingActionState = { status: "idle", message: null };

/* Desactivar o reactivar un servicio con confirmación (F-SRV-1). Nunca borra (RN-06). */
export function ServiceStatusDialog({ service }: { service: Pick<ServiceRow, "id" | "name" | "is_active"> }) {
  const [open, setOpen] = useState(false);
  const deactivate = service.is_active;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={deactivate ? "destructive" : "outline"} size="sm">
          {deactivate ? <Power aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
          {deactivate ? "Desactivar" : "Reactivar"}
          <span className="sr-only"> {service.name}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{deactivate ? "¿Desactivar este servicio?" : "¿Reactivar este servicio?"}</DialogTitle>
          <DialogDescription>
            {deactivate
              ? `«${service.name}» no se podrá añadir a líneas nuevas. Los presupuestos y órdenes que ya lo usan no cambian.`
              : `«${service.name}» se podrá volver a añadir a presupuestos y órdenes.`}
          </DialogDescription>
        </DialogHeader>
        <StatusForm service={service} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function StatusForm({
  service,
  onSuccess,
}: {
  service: Pick<ServiceRow, "id" | "name" | "is_active">;
  onSuccess: () => void;
}) {
  const announce = useAnnounce();
  const [state, formAction, pending] = useActionState(
    async (prev: BillingActionState, formData: FormData) => {
      const result = await setServiceActiveAction(prev, formData);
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
      <input type="hidden" name="id" value={service.id} />
      <input type="hidden" name="name" value={service.name} />
      <input type="hidden" name="active" value={service.is_active ? "false" : "true"} />
      <FormAlert message={state.status === "error" ? state.message : null} />
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="ghost">
            Cancelar
          </Button>
        </DialogClose>
        <Button
          type="submit"
          variant={service.is_active ? "destructive" : "default"}
          disabled={pending}
          aria-disabled={pending || undefined}
        >
          {pending ? "Guardando…" : service.is_active ? "Desactivar" : "Reactivar"}
        </Button>
      </DialogFooter>
    </form>
  );
}
