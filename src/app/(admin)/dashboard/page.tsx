import type { Metadata } from "next";

import { requireRole } from "@/lib/auth/session";

/* El título también va tras el guard: si fuera estático, saldría en el <head> para otros roles. */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("admin");
  return { title: "Panel" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/*
 * Marcador: el panel del admin llega en una unidad posterior.
 * El guard va en la página y no solo en el layout: Next renderiza la página en
 * paralelo al layout, así que sin él su contenido llegaría en el RSC payload
 * antes de la redirección (RN-05). Patrón para toda página o dato protegido.
 */
export default async function DashboardPage() {
  await requireRole("admin");
  return (
    <header className="flex flex-col gap-1.5">
      <h1 className="text-2xl font-semibold text-text-strong">Panel</h1>
      <p className="text-sm text-muted-foreground">Resumen de la operación. Próximamente.</p>
    </header>
  );
}
