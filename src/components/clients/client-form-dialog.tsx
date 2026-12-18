"use client";

import { useActionState, useState } from "react";
import { AlertCircle, Pencil, Plus } from "lucide-react";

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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createClientAction,
  updateClientAction,
  type ClientFormState,
} from "@/lib/clients/actions";
import type { ClientRow } from "@/lib/clients/queries";
import type { ClientField } from "@/lib/validation/clients";
import { useAnnounce } from "./clients-announcer";

const initialState: ClientFormState = { status: "idle", message: null, fieldErrors: {}, values: {} };

type FieldConfig = {
  name: ClientField;
  label: string;
  type?: "text" | "email" | "tel";
  autoComplete?: string;
  required?: boolean;
  hint?: string;
};

const FIELDS: readonly FieldConfig[] = [
  { name: "name", label: "Nombre", required: true, autoComplete: "organization" },
  { name: "tax_id", label: "CIF/NIF", hint: "Opcional. Único por cliente." },
  { name: "contact_name", label: "Persona de contacto", autoComplete: "name" },
  { name: "email", label: "Email", type: "email", autoComplete: "email" },
  { name: "phone", label: "Teléfono", type: "tel", autoComplete: "tel" },
  { name: "address", label: "Dirección", autoComplete: "street-address" },
];

/*
 * Alta y edición de cliente (F-CLI-1) en un diálogo. La validación real es la
 * de la Server Action (zod); `required`/`type` solo ayudan en el navegador.
 */
export function ClientFormDialog({ client }: { client?: ClientRow }) {
  const [open, setOpen] = useState(false);
  const isEdit = Boolean(client);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {isEdit ? (
          <Button variant="ghost" size="sm">
            <Pencil aria-hidden="true" />
            Editar<span className="sr-only"> {client?.name}</span>
          </Button>
        ) : (
          <Button>
            <Plus aria-hidden="true" />
            Nuevo cliente
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Editar cliente" : "Nuevo cliente"}</DialogTitle>
          <DialogDescription>Los campos marcados con * son obligatorios.</DialogDescription>
        </DialogHeader>
        {/* El formulario se monta al abrir: cada apertura empieza sin errores previos. */}
        <ClientForm client={client} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ClientForm({ client, onSuccess }: { client?: ClientRow; onSuccess: () => void }) {
  const announce = useAnnounce();
  const action = client ? updateClientAction : createClientAction;
  const [state, formAction, pending] = useActionState(
    async (prev: ClientFormState, formData: FormData) => {
      const result = await action(prev, formData);
      if (result.status === "success") {
        announce(result.message ?? "");
        onSuccess();
      }
      return result;
    },
    initialState,
  );
  const idPrefix = client ? `client-${client.id}` : "client-new";

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {client ? <input type="hidden" name="id" value={client.id} /> : null}

      {state.status === "error" && state.message ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-sm border border-err-fg bg-panel px-3 py-2.5 text-sm text-err-fg"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{state.message}</span>
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {FIELDS.map((field) => {
          const id = `${idPrefix}-${field.name}`;
          const error = state.fieldErrors[field.name];
          const hintId = field.hint && !error ? `${id}-hint` : undefined;
          const errorId = error ? `${id}-error` : undefined;
          const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
          const value = state.values[field.name] ?? client?.[field.name] ?? "";

          return (
            <div
              key={field.name}
              className={field.name === "name" || field.name === "address" ? "flex flex-col gap-2 sm:col-span-2" : "flex flex-col gap-2"}
            >
              <Label htmlFor={id}>
                {field.label}
                {field.required ? <span aria-hidden="true">*</span> : null}
              </Label>
              <Input
                id={id}
                name={field.name}
                type={field.type ?? "text"}
                autoComplete={field.autoComplete}
                required={field.required}
                defaultValue={value}
                key={`${field.name}-${value}`}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy}
              />
              {error ? (
                <p id={errorId} className="flex items-start gap-1.5 text-xs text-err-fg">
                  <AlertCircle aria-hidden="true" className="mt-px size-3.5 shrink-0" />
                  {error}
                </p>
              ) : hintId ? (
                <p id={hintId} className="text-xs text-muted-foreground">
                  {field.hint}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      <DialogFooter>
        <Button type="submit" disabled={pending} aria-disabled={pending || undefined}>
          {pending ? "Guardando…" : client ? "Guardar cambios" : "Crear cliente"}
        </Button>
      </DialogFooter>
    </form>
  );
}
