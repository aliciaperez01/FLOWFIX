"use client";

import { useActionState, useState } from "react";
import { AlertCircle, Lock, LockOpen } from "lucide-react";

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
import { setUserActiveAction, type UserStatusState } from "@/lib/users/actions";
import type { UserRow } from "@/lib/users/queries";

const initialState: UserStatusState = { status: "idle", message: null };

type StatusUser = Pick<UserRow, "id" | "full_name" | "is_active" | "role">;

/* Bloquear o desbloquear el acceso con confirmación (F-USR-3). Nunca borra (RN-06). */
export function UserStatusDialog({ user }: { user: StatusUser }) {
  const [open, setOpen] = useState(false);
  const block = user.is_active;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={block ? "destructive" : "outline"} size="sm">
          {block ? <Lock aria-hidden="true" /> : <LockOpen aria-hidden="true" />}
          {block ? "Bloquear" : "Desbloquear"}
          <span className="sr-only"> {user.full_name}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{block ? "¿Bloquear el acceso?" : "¿Desbloquear el acceso?"}</DialogTitle>
          <DialogDescription>
            {block
              ? `«${user.full_name}» no podrá iniciar sesión y su sesión abierta dejará de valer.${
                  user.role === "technician" ? " Tampoco podrá recibir asignaciones." : ""
                } No se borra nada y puedes desbloquearlo cuando quieras.`
              : `«${user.full_name}» podrá volver a iniciar sesión.${
                  user.role === "technician" ? " Su ficha de técnico se reactiva aparte desde Técnicos." : ""
                }`}
          </DialogDescription>
        </DialogHeader>
        <StatusForm user={user} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function StatusForm({ user, onSuccess }: { user: StatusUser; onSuccess: () => void }) {
  const announce = useAnnounce();
  const [state, formAction, pending] = useActionState(
    async (prev: UserStatusState, formData: FormData) => {
      const result = await setUserActiveAction(prev, formData);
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
      <input type="hidden" name="id" value={user.id} />
      <input type="hidden" name="active" value={user.is_active ? "false" : "true"} />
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
          variant={user.is_active ? "destructive" : "default"}
          disabled={pending}
          aria-disabled={pending || undefined}
        >
          {pending ? "Guardando…" : user.is_active ? "Bloquear" : "Desbloquear"}
        </Button>
      </DialogFooter>
    </form>
  );
}
