import { Suspense, type ReactNode } from "react";

import { SignOutButton } from "@/components/auth/sign-out-button";
import { AppShell } from "@/components/flow/app-shell";
import { requireRole } from "@/lib/auth/session";
import type { Role } from "@/lib/auth/roles";

/*
 * Área protegida por rol (RN-05, F-AUTH-2). El guard lee la sesión y el rol
 * en servidor; como depende de la petición, va dentro de <Suspense>
 * (cacheComponents). El contenido de la página solo se renderiza si el guard pasa.
 */
async function Guarded({ role, children }: { role: Role; children: ReactNode }) {
  await requireRole(role);
  return (
    <AppShell role={role} footer={<SignOutButton />}>
      {/*
       * Límite propio para la página: si falla al renderizar en servidor (p. ej.
       * notFound() con la respuesta ya en streaming), React la vuelve a pintar en
       * cliente solo a ella, dentro del único <main id="contenido">, y no deja
       * oculta una segunda copia del menú con su propio <main>.
       */}
      <Suspense fallback={<p className="sr-only">Cargando…</p>}>{children}</Suspense>
    </AppShell>
  );
}

function AreaFallback() {
  return (
    <main id="contenido" tabIndex={-1} className="min-h-screen outline-none" aria-busy="true">
      <p className="sr-only">Cargando…</p>
    </main>
  );
}

export function RoleArea({ role, children }: { role: Role; children: ReactNode }) {
  return (
    <Suspense fallback={<AreaFallback />}>
      <Guarded role={role}>{children}</Guarded>
    </Suspense>
  );
}
