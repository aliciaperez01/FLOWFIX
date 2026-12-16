import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { MfaCodeForm, MfaSecret } from "@/components/auth/mfa-form";
import { MfaPending, MfaShell } from "@/components/auth/mfa-shell";
import { requireMfaPending } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Activar verificación en dos pasos" };

/* Lee la sesión y puede redirigir: fuera de la validación de `instant`. */
export const instant = false;

/*
 * El SVG del QR se sirve como imagen (data URL en base64), nunca como HTML:
 * así no se inyecta marcado en la página y lo admite la CSP (`img-src data:`).
 * supabase-js ya lo entrega con el prefijo `data:image/svg+xml;utf-8,`.
 */
function qrDataUrl(qrCode: string): string {
  const svg = qrCode.replace(/^data:image\/svg\+xml;utf-8,/, "");
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

/*
 * Solo admin no demo en aal1 sin factor verificado (RN-14). Cada visita crea un
 * factor TOTP nuevo y borra antes los que quedaran sin verificar (no se acumulan).
 */
async function SetupContent() {
  const user = await requireMfaPending();
  if (user.hasVerifiedTotp) redirect("/mfa/verify");

  const supabase = await createClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const stale of factors?.all ?? []) {
    if (stale.factor_type === "totp" && stale.status === "unverified") {
      await supabase.auth.mfa.unenroll({ factorId: stale.id });
    }
  }

  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", issuer: "FlowFix" });
  if (error || !data) {
    logServerError("auth.mfa.enroll", error ?? new Error("enroll sin datos"));
    return (
      <p role="alert" className="text-sm text-err-fg">
        No se ha podido preparar la activación. Recarga la página para intentarlo de nuevo.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-text">
        <li>Escanea el código QR con tu app de autenticación.</li>
        <li>Escribe el código de 6 dígitos que te muestre.</li>
      </ol>
      {/* eslint-disable-next-line @next/next/no-img-element -- data URL generada en servidor; next/image no aporta nada aquí */}
      <img
        src={qrDataUrl(data.totp.qr_code)}
        alt="Código QR para añadir FlowFix a tu app de autenticación"
        width={192}
        height={192}
        className="mx-auto size-48 rounded-sm bg-brand-tile p-2"
      />
      <MfaSecret secret={data.totp.secret} />
      <MfaCodeForm factorId={data.id} />
    </div>
  );
}

export default function MfaSetupPage() {
  return (
    <MfaShell
      title="Activa la verificación en dos pasos"
      description="Como administrador necesitas una app de autenticación (TOTP) para entrar."
    >
      <Suspense fallback={<MfaPending />}>
        <SetupContent />
      </Suspense>
    </MfaShell>
  );
}
