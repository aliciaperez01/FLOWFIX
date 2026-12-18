"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

import { cn } from "@/lib/utils";
import { THEME_STORAGE_KEY, type Theme } from "@/lib/theme";

const DARK_QUERY = "(prefers-color-scheme: dark)";

function readStoredTheme(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function subscribe(onChange: () => void) {
  const media = window.matchMedia(DARK_QUERY);
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  media.addEventListener("change", onChange);
  return () => {
    observer.disconnect();
    media.removeEventListener("change", onChange);
  };
}

function isDarkNow() {
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "dark" || attr === "light") return attr === "dark";
  return window.matchMedia(DARK_QUERY).matches;
}

/*
 * Estado del tema y cambio con persistencia (clave THEME_STORAGE_KEY).
 * Lo comparten el interruptor en píldora (login) y el del menú lateral.
 */
function useThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDarkNow, () => false);

  // En desarrollo, el doble montaje de Strict Mode borra el atributo que puso
  // el script inline; se vuelve a aplicar antes de pintar. En producción no cambia nada.
  useLayoutEffect(() => {
    const stored = readStoredTheme();
    if (stored) document.documentElement.setAttribute("data-theme", stored);
  }, []);

  function toggle() {
    const next: Theme = isDarkNow() ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Sin almacenamiento (modo privado, bloqueo): el cambio vale para esta visita.
    }
  }

  return { dark, toggle };
}

/*
 * Interruptor en píldora (§6.4): neo hundido con sol y luna y un mando neo.
 * aria-pressed = modo oscuro. La posición del mando sale del CSS del tema
 * (variante dark:), así no parpadea antes de hidratar.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { dark, toggle } = useThemeToggle();

  return (
    <button
      type="button"
      aria-pressed={dark}
      aria-label="Modo oscuro"
      title={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
      onClick={toggle}
      data-slot="theme-toggle"
      className={cn(
        "relative inline-grid h-9 w-19 shrink-0 grid-cols-2 items-center rounded-full bg-surface p-1 text-muted-foreground neo-inset",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="absolute top-1 left-1 h-7 w-8.5 rounded-full bg-surface neo-soft transition-transform motion-reduce:transition-none dark:translate-x-8.5"
      />
      <Sun
        aria-hidden="true"
        className="relative z-10 size-4 justify-self-center text-text-strong transition-colors dark:text-muted-foreground"
      />
      <Moon
        aria-hidden="true"
        className="relative z-10 size-4 justify-self-center transition-colors dark:text-text-strong"
      />
    </button>
  );
}

/*
 * Interruptor del menú lateral, con el mismo aspecto que los enlaces: icono
 * del tema actual (luna en oscuro, sol en claro; lo decide el CSS para no
 * parpadear), texto «Modo oscuro» y un mini interruptor neo (pista hundida y
 * mando elevado con las sombras del menú, `flow-side-neo`, #51). Plegado, solo queda
 * el icono; el nombre accesible y el title se mantienen.
 */
export function ThemeNavToggle() {
  const { dark, toggle } = useThemeToggle();

  return (
    <button
      type="button"
      aria-pressed={dark}
      aria-label="Modo oscuro"
      title={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
      onClick={toggle}
      data-slot="theme-toggle"
      className="flow-side-link flex w-full items-center gap-3 rounded-sm px-3 py-2.25 text-nav-fg opacity-82 transition-[background-color,opacity] hover:bg-nav-hover hover:opacity-100 focus-visible:outline-accent active:bg-nav-control"
    >
      <Sun aria-hidden="true" className="size-5 shrink-0 dark:hidden" strokeWidth={1.8} />
      <Moon aria-hidden="true" className="hidden size-5 shrink-0 dark:block" strokeWidth={1.8} />
      <span className="flow-side-label min-w-0 flex-1 text-left wrap-break-word">Modo oscuro</span>
      <span
        aria-hidden="true"
        className="flow-side-extra flow-side-neo relative h-5 w-9 shrink-0 rounded-full bg-nav-bg neo-inset"
      >
        <span className="absolute top-0.75 left-0.75 size-3.5 rounded-full bg-nav-fg neo-soft transition-transform duration-200 ease-out motion-reduce:transition-none dark:translate-x-4" />
      </span>
    </button>
  );
}
