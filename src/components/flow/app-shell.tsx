"use client";

import { useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import {
  Activity,
  Building2,
  CalendarDays,
  ChevronLeft,
  ClipboardList,
  LayoutDashboard,
  ListChecks,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import type { Role } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";
import { BrandMark, Wordmark } from "@/components/flow/brand-mark";
import { ThemeNavToggle } from "@/components/flow/theme-toggle";
import { TooltipProvider } from "@/components/ui/tooltip";

/*
 * Navegación lateral plegable (§6.4): 224px ↔ 68px. Plegada, cada enlace
 * conserva su nombre accesible (texto sr-only) y un title.
 * En pantallas ≤ 760px empieza plegada; antes de hidratar lo resuelve el CSS
 * (.flow-side sin data-state) para que no haya salto.
 *
 * Las rutas de las secciones aún no existen: los enlaces se muestran con
 * href="#" y aria-disabled="true", y no navegan. Cuando exista la ruta,
 * se pone `available: true` y se cambiará <a> por <Link>.
 *
 * Debajo de la navegación, el interruptor de tema (único en el área privada;
 * el login tiene el suyo). TooltipProvider común para los textos recortados.
 *
 * La navegación depende del rol (calculado en servidor y pasado como prop).
 * Es solo presentación: la protección real está en los layouts y los guards.
 */

export type NavSection =
  | "dashboard"
  | "work-orders"
  | "planning"
  | "clients"
  | "technicians"
  | "users"
  | "activity"
  | "my-orders";

type NavItem = {
  id: NavSection;
  label: string;
  href: string;
  icon: LucideIcon;
  available: boolean;
};

const ADMIN_NAV: readonly NavItem[] = [
  { id: "dashboard", label: "Panel", href: "/dashboard", icon: LayoutDashboard, available: true },
  { id: "work-orders", label: "Órdenes de trabajo", href: "/work-orders", icon: ClipboardList, available: true },
  { id: "planning", label: "Planificación", href: "/planning", icon: CalendarDays, available: true },
  { id: "clients", label: "Clientes", href: "/clients", icon: Building2, available: true },
  { id: "technicians", label: "Técnicos", href: "/technicians", icon: Wrench, available: true },
  { id: "users", label: "Usuarios", href: "/users", icon: Users, available: true },
  { id: "activity", label: "Actividad", href: "/activity", icon: Activity, available: true },
];

const TECHNICIAN_NAV: readonly NavItem[] = [
  { id: "my-orders", label: "Tareas pendientes", href: "/my-orders", icon: ListChecks, available: true },
];

const NAV_BY_ROLE: Record<Role, readonly NavItem[]> = {
  admin: ADMIN_NAV,
  technician: TECHNICIAN_NAV,
};

const NARROW_QUERY = "(max-width: 760px)";

function subscribeNarrow(onChange: () => void) {
  const media = window.matchMedia(NARROW_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function AppShell({
  children,
  current,
  role = "admin",
  footer,
}: {
  children: ReactNode;
  current?: NavSection;
  role?: Role;
  /* Contenido al pie del menú lateral (p. ej. cierre de sesión). */
  footer?: ReactNode;
}) {
  const navItems = NAV_BY_ROLE[role];
  const pathname = usePathname();
  const sideId = useId();
  // null en servidor: el ancho inicial lo decide el CSS por media query.
  const narrow = useSyncExternalStore<boolean | null>(
    subscribeNarrow,
    () => window.matchMedia(NARROW_QUERY).matches,
    () => null,
  );
  // La elección manual vale mientras no cambie el tipo de pantalla.
  const [manual, setManual] = useState<{ collapsed: boolean; narrow: boolean | null } | null>(null);
  const collapsed: boolean | null =
    manual && manual.narrow === narrow ? manual.collapsed : narrow;

  function toggle() {
    const isCollapsed = collapsed ?? false;
    setManual({ collapsed: !isCollapsed, narrow });
  }

  const state = collapsed === null ? undefined : collapsed ? "collapsed" : "expanded";

  return (
    <TooltipProvider>
      <div className="grid min-h-screen grid-cols-[auto_minmax(0,1fr)]">
        <aside
          id={sideId}
          aria-label="Menú lateral"
          data-state={state}
          className="flow-side bg-nav-bg text-nav-fg"
        >
          {/* El fondo (aside) se estira con toda la página; el contenido queda fijo a la altura visible. */}
          <div className="sticky top-0 flex h-dvh flex-col gap-5 overflow-y-auto px-3 py-5">
          <div className="flow-side-top flex min-h-8 items-center justify-between gap-2">
            <div className="flow-side-brand flex items-center gap-2.5 overflow-hidden pl-2 text-[0.9375rem] whitespace-nowrap">
              <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-sm bg-brand-tile">
                <BrandMark className="size-5.5" />
              </span>
              <Wordmark className="flow-side-label text-nav-fg" fixClassName="text-nav-brand-fix" />
            </div>
            <button
              type="button"
              aria-controls={sideId}
              aria-expanded={collapsed === null ? undefined : !collapsed}
              aria-label={collapsed ? "Desplegar menú" : "Plegar menú"}
              title={collapsed ? "Desplegar menú" : "Plegar menú"}
              onClick={toggle}
              className="grid size-8 shrink-0 place-items-center rounded-sm bg-nav-control text-nav-fg transition-colors hover:bg-nav-control-hover focus-visible:outline-accent"
            >
              <ChevronLeft aria-hidden="true" className="flow-side-chevron size-4.5 transition-transform" />
            </button>
          </div>

          <nav aria-label="Navegación principal">
            <ul className="flex flex-col gap-0.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                /* Sección actual: su ruta o una subruta (/activity/services); el «/» evita que /activity marque /activityx. */
                const isCurrent = current
                  ? item.id === current
                  : item.available && (pathname === item.href || pathname.startsWith(`${item.href}/`));
                const title = item.available ? item.label : `${item.label} (próximamente)`;
                return (
                  <li key={item.id}>
                    <a
                      href={item.available ? item.href : "#"}
                      aria-disabled={item.available ? undefined : true}
                      aria-current={isCurrent ? "page" : undefined}
                      title={title}
                      onClick={item.available ? undefined : (event) => event.preventDefault()}
                      className={cn(
                        "flow-side-link flex items-center gap-3 rounded-sm px-3 py-2.25 whitespace-nowrap text-nav-fg opacity-82 transition-[background-color,opacity] hover:bg-nav-hover hover:opacity-100 focus-visible:outline-accent",
                        isCurrent && "bg-nav-active opacity-100 shadow-[inset_3px_0_0_var(--accent)]",
                        !item.available && "cursor-not-allowed",
                      )}
                    >
                      <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.8} />
                      <span className="flow-side-label">{item.label}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="border-t border-nav-control pt-3">
            <ThemeNavToggle />
          </div>

          {footer ? <div className="mt-auto">{footer}</div> : null}
          </div>
        </aside>

        <main
          id="contenido"
          tabIndex={-1}
          className="flex min-w-0 flex-col gap-7 px-4 pt-7 pb-12 outline-none min-[761px]:px-8"
        >
          {children}
        </main>
      </div>
    </TooltipProvider>
  );
}
