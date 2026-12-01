import type { Metadata } from "next";

import { requireRole } from "@/lib/auth/session";

/* El título también va tras el guard: si fuera estático, saldría en el <head> para otros roles. */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("technician");
  return { title: "Mis órdenes" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/*
 * Marcador: la lista de órdenes del técnico llega en una unidad posterior.
 * Guard en la página además del layout (el layout no impide que la página se renderice).
 */
export default async function MyOrdersPage() {
  await requireRole("technician");
  return (
    <header className="flex flex-col gap-1.5">
      <h1 className="text-2xl font-semibold text-text-strong">Mis órdenes</h1>
      <p className="text-sm text-muted-foreground">Tus órdenes asignadas. Próximamente.</p>
    </header>
  );
}
