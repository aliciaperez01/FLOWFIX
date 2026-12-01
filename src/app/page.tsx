import { Suspense } from "react";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth/session";
import { homeFor } from "@/lib/auth/roles";

/*
 * La raíz no tiene contenido propio: sin sesión el proxy ya redirige a /login;
 * con sesión se lleva a cada rol a su área (F-AUTH-3).
 */
/* Siempre redirige: fuera de la validación de `instant`. */
export const instant = false;

async function RoleRedirect(): Promise<null> {
  const user = await getCurrentUser();
  redirect(user ? homeFor(user.role) : "/login");
}

export default function Home() {
  return (
    <Suspense fallback={null}>
      <RoleRedirect />
    </Suspense>
  );
}
