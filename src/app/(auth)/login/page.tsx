import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { LoginForm } from "@/components/auth/login-form";
import { BrandMark, Wordmark } from "@/components/flow/brand-mark";
import { ThemeToggle } from "@/components/flow/theme-toggle";
import { getCurrentUser } from "@/lib/auth/session";
import { homeFor } from "@/lib/auth/roles";

export const metadata: Metadata = { title: "Iniciar sesión" };

/* Con sesión válida redirige al área del rol: fuera de la validación de `instant`. */
export const instant = false;

/* Si ya hay sesión válida, lleva al área de su rol. Lee cookies: va tras Suspense. */
async function RedirectIfSignedIn() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role));
  return null;
}

export default function LoginPage() {
  return (
    <main
      id="contenido"
      tabIndex={-1}
      className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 py-12 outline-none"
    >
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
      </Suspense>

      <div className="flex w-full max-w-sm flex-col gap-6 rounded-md bg-panel p-[min(2rem,10vw)] neo-raised">
        <div className="flex flex-col gap-1.5">
          <p className="flex items-center gap-2 text-lg text-text-strong">
            <BrandMark className="size-7" />
            <Wordmark fixClassName="text-brand-fix" />
          </p>
          <h1 className="text-2xl font-semibold text-text-strong">Iniciar sesión</h1>
          <p className="text-sm text-muted-foreground">Accede con tu email y contraseña.</p>
        </div>
        <LoginForm />
      </div>

      <ThemeToggle />
    </main>
  );
}
