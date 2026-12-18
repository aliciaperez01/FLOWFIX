"use client";

import { useActionState, useState } from "react";
import { AlertCircle, Eye, EyeOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn, type LoginState } from "@/lib/auth/actions";

const initialState: LoginState = { error: null, email: "" };

/*
 * Formulario de inicio de sesión (F-AUTH-1). Funciona sin JavaScript
 * (Server Action). El error es genérico y se anuncia con role="alert".
 * `required`/`type=email` son solo ayuda de UX: la validación real es en servidor.
 */
export function LoginForm() {
  const [state, formAction, pending] = useActionState(signIn, initialState);
  const hasError = Boolean(state.error);
  // Vale solo para el resultado actual: tras cada envío la contraseña vuelve a estar oculta.
  const [shownFor, setShownFor] = useState<LoginState | null>(null);
  const shown = shownFor === state;
  const revealLabel = shown ? "Ocultar contraseña" : "Ver contraseña";
  const RevealIcon = shown ? Eye : EyeOff;

  return (
    <form action={formAction} onSubmit={() => setShownFor(null)} className="flex flex-col gap-5" noValidate={false}>
      {hasError ? (
        <p
          id="login-error"
          role="alert"
          className="flex items-start gap-2 rounded-sm border border-err-fg bg-panel px-3 py-2.5 text-sm text-err-fg"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{state.error}</span>
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.email}
          key={state.email}
          aria-invalid={hasError || undefined}
          aria-describedby={hasError ? "login-error" : undefined}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Contraseña</Label>
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={shown ? "text" : "password"}
            autoComplete="current-password"
            autoCapitalize="none"
            spellCheck={false}
            required
            aria-invalid={hasError || undefined}
            aria-describedby={hasError ? "login-error" : undefined}
            className="pr-11 [&::-ms-reveal]:hidden"
          />
          {/* Nombre con texto sr-only y no aria-label: la etiqueta «Contraseña» sigue siendo solo del campo. */}
          <button
            type="button"
            title={revealLabel}
            aria-controls="password"
            onClick={() => setShownFor(shown ? null : state)}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-sm text-muted-foreground transition-colors after:absolute after:inset-x-0 after:-inset-y-1 hover:text-text-strong focus-visible:-outline-offset-2 [@media(scripting:none)]:hidden"
          >
            <RevealIcon aria-hidden="true" className="size-4.5" strokeWidth={1.8} />
            <span className="sr-only">{revealLabel}</span>
          </button>
        </div>
      </div>

      <Button type="submit" size="lg" disabled={pending} aria-disabled={pending || undefined}>
        {pending ? "Entrando…" : "Iniciar sesión"}
      </Button>
    </form>
  );
}
