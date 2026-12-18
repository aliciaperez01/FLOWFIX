import { LogOut } from "lucide-react";

import { signOut } from "@/lib/auth/actions";

/* Cierre de sesión (CA-5): formulario con Server Action, funciona sin JavaScript. */
export function SignOutButton() {
  return (
    <form action={signOut}>
      <button
        type="submit"
        title="Cerrar sesión"
        className="flow-side-link flex w-full items-center gap-3 rounded-sm px-3 py-2.25 text-left text-nav-fg opacity-82 transition-[background-color,opacity] hover:bg-nav-hover hover:opacity-100 focus-visible:outline-accent"
      >
        <LogOut aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.8} />
        <span className="flow-side-label min-w-0 wrap-break-word">Cerrar sesión</span>
      </button>
    </form>
  );
}
