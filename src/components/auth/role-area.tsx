import { Suspense, type ReactNode } from "react";

import { SignOutButton } from "@/components/auth/sign-out-button";
import { AppShell } from "@/components/flow/app-shell";
import { LoadingSkeleton } from "@/components/flow/loading-skeleton";
import { NotificationsRefresher } from "@/components/notifications/notifications-refresher";
import { requireRole } from "@/lib/auth/session";
import type { Role } from "@/lib/auth/roles";
import { getUnreadNotificationsCount } from "@/lib/notifications/queries";

/*
 * Área protegida por rol (RN-05, F-AUTH-2). El guard lee la sesión y el rol
 * en servidor; como depende de la petición, va dentro de <Suspense>
 * (cacheComponents). El contenido de la página solo se renderiza si el guard pasa.
 */
async function Guarded({ role, children }: { role: Role; children: ReactNode }) {
  await requireRole(role);
  // Avisos del técnico (F-NOT-1): el contador de la campana se lee aquí; NotificationsRefresher lo
  // mantiene al día al navegar y cada 60 s con la pestaña visible.
  const unread = role === "technician" ? await getUnreadNotificationsCount() : 0;
  return (
    <AppShell role={role} footer={<SignOutButton />} unreadNotifications={unread}>
      {role === "technician" ? <NotificationsRefresher /> : null}
      {/*
       * Límite propio para la página: si falla al renderizar en servidor (p. ej.
       * notFound() con la respuesta ya en streaming), React la vuelve a pintar en
       * cliente solo a ella, dentro del único <main id="contenido">, y no deja
       * oculta una segunda copia del menú con su propio <main>.
       */}
      <Suspense fallback={<LoadingSkeleton />}>{children}</Suspense>
    </AppShell>
  );
}

function AreaFallback() {
  return (
    <main id="contenido" tabIndex={-1} className="min-h-screen outline-none" aria-busy="true">
      <LoadingSkeleton />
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
