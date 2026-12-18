"use client";

import { useActionState, useState } from "react";
import { AlertCircle, Pencil } from "lucide-react";

import { useAnnounce } from "@/components/flow/action-announcer";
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
import { updateTechnicianAction, type TechnicianFormState } from "@/lib/technicians/actions";
import type { TechnicianRow } from "@/lib/technicians/queries";
import type { TechnicianField } from "@/lib/validation/technicians";

const initialState: TechnicianFormState = { status: "idle", message: null, fieldErrors: {}, values: {} };

type FieldConfig = {
  name: TechnicianField;
  label: string;
  type?: "text" | "tel";
  autoComplete?: string;
  required?: boolean;
  wide?: boolean;
};

const FIELDS: readonly FieldConfig[] = [
  { name: "full_name", label: "Nombre", required: true, autoComplete: "name", wide: true },
  { name: "phone", label: "Teléfono", type: "tel", autoComplete: "tel" },
  { name: "specialty", label: "Especialidad", autoComplete: "off" },
];

/*
 * Edición de técnico (F-TEC-1) en un diálogo. La validación real es la de la
 * Server Action (zod); `required`/`type` solo ayudan en el navegador.
 */
export function TechnicianFormDialog({ technician }: { technician: TechnicianRow }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <Pencil aria-hidden="true" />
          Editar<span className="sr-only"> {technician.full_name}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Editar técnico</DialogTitle>
          <DialogDescription>Los campos marcados con * son obligatorios.</DialogDescription>
        </DialogHeader>
        {/* El formulario se monta al abrir: cada apertura empieza sin errores previos. */}
        <TechnicianForm technician={technician} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function TechnicianForm({ technician, onSuccess }: { technician: TechnicianRow; onSuccess: () => void }) {
  const announce = useAnnounce();
  const [state, formAction, pending] = useActionState(
    async (prev: TechnicianFormState, formData: FormData) => {
      const result = await updateTechnicianAction(prev, formData);
      if (result.status === "success") {
        announce(result.message ?? "");
        onSuccess();
      }
      return result;
    },
    initialState,
  );
  const idPrefix = `technician-${technician.id}`;

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={technician.id} />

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
          const errorId = error ? `${id}-error` : undefined;
          const value = state.values[field.name] ?? technician[field.name] ?? "";

          return (
            <div
              key={field.name}
              className={field.wide ? "flex flex-col gap-2 sm:col-span-2" : "flex flex-col gap-2"}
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
                aria-describedby={errorId}
              />
              {error ? (
                <p id={errorId} className="flex items-start gap-1.5 text-xs text-err-fg">
                  <AlertCircle aria-hidden="true" className="mt-px size-3.5 shrink-0" />
                  {error}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      <DialogFooter>
        <Button type="submit" disabled={pending} aria-disabled={pending || undefined}>
          {pending ? "Guardando…" : "Guardar cambios"}
        </Button>
      </DialogFooter>
    </form>
  );
}
