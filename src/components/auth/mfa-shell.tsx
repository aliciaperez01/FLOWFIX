import type { ReactNode } from "react";
import { LogOut } from "lucide-react";

import { BrandMark, Wordmark } from "@/components/flow/brand-mark";
import { ThemeToggle } from "@/components/flow/theme-toggle";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth/actions";

/*
 * Marco de las pantallas de doble factor (RN-14), con el mismo panel que el login.
 * En sesión aal1 lo único disponible es esto y cerrar sesión (ARCHITECTURE §5.3).
 */
export function MfaShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main
      id="contenido"
      tabIndex={-1}
      className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 py-12 outline-none"
    >
      <div className="flex w-full max-w-sm flex-col gap-6 rounded-md bg-panel p-8 neo-raised">
        <div className="flex flex-col gap-1.5">
          <p className="flex items-center gap-2 text-lg text-text-strong">
            <BrandMark className="size-7" />
            <Wordmark fixClassName="text-brand-fix" />
          </p>
          <h1 className="text-2xl font-semibold text-text-strong">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>

        {children}

        <form action={signOut} className="flex justify-center">
          <Button type="submit" variant="ghost">
            <LogOut aria-hidden="true" />
            Cerrar sesión
          </Button>
        </form>
      </div>

      <ThemeToggle />
    </main>
  );
}

/* Mientras se lee la sesión. */
export function MfaPending() {
  return (
    <p className="text-sm text-muted-foreground" aria-busy="true">
      Cargando…
    </p>
  );
}
