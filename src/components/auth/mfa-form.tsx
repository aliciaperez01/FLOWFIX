"use client";

import { useActionState, useState } from "react";
import { AlertCircle, Check, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { confirmMfaSetup, verifyMfa, type MfaState } from "@/lib/auth/mfa-actions";

const initialState: MfaState = { error: null };

/*
 * Formulario del código TOTP (RN-14). Funciona sin JavaScript (Server Action).
 * `pattern`/`inputMode` son ayuda de UX: la validación real es en servidor.
 * En /mfa/setup lleva el id del factor recién creado (el servidor comprueba que es del usuario).
 */
export function MfaCodeForm({ factorId }: { factorId?: string }) {
  const [state, formAction, pending] = useActionState(
    factorId ? confirmMfaSetup : verifyMfa,
    initialState,
  );
  const hasError = Boolean(state.error);

  return (
    <form action={formAction} className="flex flex-col gap-5">
      {factorId ? <input type="hidden" name="factorId" value={factorId} /> : null}

      {hasError ? (
        <p
          id="mfa-error"
          role="alert"
          className="flex items-start gap-2 rounded-sm border border-err-fg bg-panel px-3 py-2.5 text-sm text-err-fg"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{state.error}</span>
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <Label htmlFor="code">Código de 6 dígitos</Label>
        <Input
          id="code"
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          required
          autoFocus
          className="font-mono tracking-widest"
          aria-invalid={hasError || undefined}
          aria-describedby={hasError ? "mfa-error" : undefined}
        />
      </div>

      <Button type="submit" size="lg" disabled={pending} aria-disabled={pending || undefined}>
        {pending ? "Comprobando…" : factorId ? "Activar" : "Verificar"}
      </Button>
    </form>
  );
}

/* Secreto para escribirlo a mano si no se puede escanear el QR; botón para copiarlo. */
export function MfaSecret({ secret }: { secret: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="mfa-secret">Clave para introducirla a mano</Label>
      <div className="flex items-center gap-2">
        <Input
          id="mfa-secret"
          readOnly
          value={secret}
          className="font-mono text-xs"
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button type="button" variant="outline" size="icon" onClick={copy} aria-label="Copiar clave">
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </Button>
      </div>
      <p aria-live="polite" className="sr-only">
        {copied ? "Clave copiada" : ""}
      </p>
    </div>
  );
}
