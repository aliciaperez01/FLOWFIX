"use client";

import { useActionState, useState } from "react";
import { AlertCircle, UserPlus } from "lucide-react";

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
import { createUserAction, type UserFormState } from "@/lib/users/actions";
import type { UserField, UserRole } from "@/lib/validation/users";

const initialState: UserFormState = { status: "idle", message: null, fieldErrors: {}, values: {} };

const ROLE_OPTIONS: readonly { value: UserRole; label: string }[] = [
  { value: "technician", label: "Técnico" },
  { value: "admin", label: "Administrador" },
];

type FieldConfig = {
  name: Exclude<UserField, "role">;
  label: string;
  type?: "text" | "email" | "tel" | "password";
  autoComplete?: string;
  required?: boolean;
  hint?: string;
  wide?: boolean;
};

const ACCOUNT_FIELDS: readonly FieldConfig[] = [
  { name: "full_name", label: "Nombre", required: true, autoComplete: "off", wide: true },
  { name: "email", label: "Email", type: "email", required: true, autoComplete: "off", wide: true },
  {
    name: "password",
    label: "Contraseña temporal",
    type: "password",
    required: true,
    autoComplete: "new-password",
    hint: "10 a 72 caracteres, con minúscula, mayúscula, número y símbolo. Comunícasela al usuario.",
    wide: true,
  },
];

const TECHNICIAN_FIELDS: readonly FieldConfig[] = [
  { name: "phone", label: "Teléfono", type: "tel", autoComplete: "off", hint: "Opcional." },
  { name: "specialty", label: "Especialidad", autoComplete: "off", hint: "Opcional." },
];

const selectClass =
  "h-9 rounded-sm border border-input bg-panel px-2.5 text-sm text-text-strong transition-[border-color,box-shadow] outline-none hover:border-struct focus-visible:border-struct focus-visible:ring-3 focus-visible:ring-accent/55 aria-invalid:border-err-fg";

/*
 * Alta de usuario (F-USR-2) en un diálogo. La validación real es la de la
 * Server Action (zod); `required`/`type` solo ayudan en el navegador.
 * Si el rol es técnico, se piden también los datos de su ficha.
 */
export function UserFormDialog() {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus aria-hidden="true" />
          Nuevo usuario
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nuevo usuario</DialogTitle>
          <DialogDescription>Los campos marcados con * son obligatorios.</DialogDescription>
        </DialogHeader>
        {/* El formulario se monta al abrir: cada apertura empieza sin errores previos. */}
        <UserForm onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function UserForm({ onSuccess }: { onSuccess: () => void }) {
  const announce = useAnnounce();
  const [role, setRole] = useState<UserRole>("technician");
  const [state, formAction, pending] = useActionState(
    async (prev: UserFormState, formData: FormData) => {
      const result = await createUserAction(prev, formData);
      if (result.status === "success") {
        announce(result.message ?? "");
        onSuccess();
      }
      return result;
    },
    initialState,
  );

  const roleError = state.fieldErrors.role;

  function renderField(field: FieldConfig) {
    const id = `user-new-${field.name}`;
    const error = state.fieldErrors[field.name];
    const hintId = field.hint && !error ? `${id}-hint` : undefined;
    const errorId = error ? `${id}-error` : undefined;
    const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
    const value = field.name === "password" ? "" : (state.values[field.name] ?? "");

    return (
      <div key={field.name} className={field.wide ? "flex flex-col gap-2 sm:col-span-2" : "flex flex-col gap-2"}>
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
          minLength={field.name === "password" ? 8 : undefined}
          defaultValue={value}
          key={`${field.name}-${value}-${state.status}`}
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
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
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
        {ACCOUNT_FIELDS.map(renderField)}

        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor="user-new-role">
            Rol<span aria-hidden="true">*</span>
          </Label>
          <select
            id="user-new-role"
            name="role"
            required
            value={role}
            onChange={(event) => setRole(event.target.value as UserRole)}
            aria-invalid={roleError ? true : undefined}
            aria-describedby={roleError ? "user-new-role-error" : undefined}
            className={selectClass}
          >
            {ROLE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {roleError ? (
            <p id="user-new-role-error" className="flex items-start gap-1.5 text-xs text-err-fg">
              <AlertCircle aria-hidden="true" className="mt-px size-3.5 shrink-0" />
              {roleError}
            </p>
          ) : null}
        </div>

        {role === "technician" ? TECHNICIAN_FIELDS.map(renderField) : null}
      </div>

      <DialogFooter>
        <Button type="submit" disabled={pending} aria-disabled={pending || undefined}>
          {pending ? "Creando…" : "Crear usuario"}
        </Button>
      </DialogFooter>
    </form>
  );
}
