import type { ReactNode } from "react";

import { RoleArea } from "@/components/auth/role-area";

/*
 * El guard lee la sesión y puede redirigir (sin sesión o rol distinto): la ruta
 * no puede ser instantánea y se excluye de la validación de `instant`.
 */
export const instant = false;

export default function TechnicianLayout({ children }: { children: ReactNode }) {
  return <RoleArea role="technician">{children}</RoleArea>;
}
