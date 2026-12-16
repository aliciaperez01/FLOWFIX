import { Suspense } from "react";
import type { Metadata } from "next";

import { MfaCodeForm } from "@/components/auth/mfa-form";
import { MfaPending, MfaShell } from "@/components/auth/mfa-shell";
import { requireMfaPending } from "@/lib/auth/session";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Verificación en dos pasos" };

/* Lee la sesión y puede redirigir: fuera de la validación de `instant`. */
export const instant = false;

/* Solo admin no demo en aal1 con factor verificado (RN-14). */
async function VerifyContent() {
  const user = await requireMfaPending();
  if (!user.hasVerifiedTotp) redirect("/mfa/setup");
  return <MfaCodeForm />;
}

export default function MfaVerifyPage() {
  return (
    <MfaShell
      title="Verificación en dos pasos"
      description="Abre tu app de autenticación e introduce el código de 6 dígitos de FlowFix."
    >
      <Suspense fallback={<MfaPending />}>
        <VerifyContent />
      </Suspense>
    </MfaShell>
  );
}
