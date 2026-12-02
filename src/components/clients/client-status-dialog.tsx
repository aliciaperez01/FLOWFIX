"use client";

import { useActionState, useState } from "react";
import { AlertCircle, Power, RotateCcw } from "lucide-react";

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
import { setClientActiveAction, type ClientStatusState } from "@/lib/clients/actions";
import type { ClientRow } from "@/lib/clients/queries";
import { useAnnounce } from "./clients-announcer";

const initialState: ClientStatusState = { status: "idle", message: null };

/* Desactivar o reactivar un cliente con confirmación (F-CLI-2). Nunca borra (RN-06). */
export function ClientStatusDialog({ client }: { client: Pick<ClientRow, "id" | "name" | "is_active"> }) {
  const [open, setOpen] = useState(false);
  const deactivate = client.is_active;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={deactivate ? "destructive" : "outline"} size="sm">
          {deactivate ? <Power aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
          {deactivate ? "Desactivar" : "Reactivar"}
          <span className="sr-only"> {client.name}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{deactivate ? "¿Desactivar este cliente?" : "¿Reactivar este cliente?"}</DialogTitle>
          <DialogDescription>
            {deactivate
              ? `«${client.name}» no admitirá órdenes nuevas. Su historial se conserva y puedes reactivarlo cuando quieras.`
              : `«${client.name}» volverá a admitir órdenes nuevas.`}
          </DialogDescription>
        </DialogHeader>
        <StatusForm client={client} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function StatusForm({
  client,
  onSuccess,
}: {
  client: Pick<ClientRow, "id" | "is_active">;
  onSuccess: () => void;
}) {
  const announce = useAnnounce();
  const [state, formAction, pending] = useActionState(
    async (prev: ClientStatusState, formData: FormData) => {
      const result = await setClientActiveAction(prev, formData);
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
      <input type="hidden" name="id" value={client.id} />
      <input type="hidden" name="active" value={client.is_active ? "false" : "true"} />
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
          variant={client.is_active ? "destructive" : "default"}
          disabled={pending}
          aria-disabled={pending || undefined}
        >
          {pending ? "Guardando…" : client.is_active ? "Desactivar" : "Reactivar"}
        </Button>
      </DialogFooter>
    </form>
  );
}
