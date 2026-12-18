"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import {
  Activity,
  Bell,
  Building2,
  CalendarDays,
  ChevronLeft,
  ClipboardList,
  LayoutDashboard,
  ListChecks,
  Menu,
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
 * Navegación lateral plegable (§6.4): 14rem ↔ 4.25rem (224px ↔ 68px con el
 * texto normal). Plegada, cada enlace conserva su nombre accesible (texto
 * sr-only) y un title. Desplegada en móvil, va por encima del contenido.
 * En pantallas ≤ 760px empieza plegada; antes de hidratar lo resuelve el CSS
 * (.flow-side sin data-state) para que no haya salto.
 *
 * Técnico en ≤ 760px: sin carril. Barra superior fija y menú oculto que se abre
 * por encima como columna de iconos; lo resuelve el CSS con data-role.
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
  | "my-orders"
  | "notifications";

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
  { id: "notifications", label: "Avisos", href: "/my-orders/notifications", icon: Bell, available: true },
];

/* Sección actual: la de ruta más larga que coincide (/my-orders/notifications no marca /my-orders). */
function currentSection(items: readonly NavItem[], pathname: string): NavSection | undefined {
  let best: NavItem | undefined;
  for (const item of items) {
    if (!item.available) continue;
    /* Su ruta o una subruta (/activity/services); el «/» evita que /activity marque /activityx. */
    if (pathname !== item.href && !pathname.startsWith(`${item.href}/`)) continue;
    if (!best || item.href.length > best.href.length) best = item;
  }
  return best?.id;
}

/* Contador de la campana: número visible (máx. «99+») y texto completo para lectores de pantalla. */
function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className="absolute -top-1.5 -right-2 grid h-4 min-w-4 place-items-center rounded-full bg-nav-fg px-1 text-[0.625rem] leading-none font-semibold text-nav-bg tabular-nums"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

function unreadLabel(count: number): string {
  if (count <= 0) return "sin avisos nuevos";
  return count === 1 ? "1 aviso sin leer" : `${count} avisos sin leer`;
}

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
  unreadNotifications = 0,
}: {
  children: ReactNode;
  current?: NavSection;
  role?: Role;
  /* Contenido al pie del menú lateral (p. ej. cierre de sesión). */
  footer?: ReactNode;
  /* Avisos sin leer del técnico (F-NOT-1), leídos en servidor por el layout. */
  unreadNotifications?: number;
}) {
  const navItems = NAV_BY_ROLE[role];
  const pathname = usePathname();
  const activeSection = current ?? currentSection(navItems, pathname);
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

  /*
   * Móvil con el menú desplegado: el contenido queda inert (y el CSS retira
   * «Saltar al contenido»); se pliega con Escape o al acceder a una sección.
   */
  const toggleRef = useRef<HTMLButtonElement>(null);
  const barToggleRef = useRef<HTMLButtonElement>(null);
  const hasBar = role === "technician";
  const mobileOpen = narrow === true && collapsed === false;

  /* En document: al tocar el contenido inert, el foco pasa a <body>, fuera del menú. */
  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      event.preventDefault();
      setManual({ collapsed: true, narrow: true });
      (hasBar ? barToggleRef : toggleRef).current?.focus();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen, hasBar]);

  function onItemClick(event: MouseEvent<HTMLAnchorElement>, item: NavItem) {
    if (!item.available) {
      event.preventDefault();
      return;
    }
    /* Abrir en otra pestaña no sale de esta página: el menú sigue como estaba. */
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (mobileOpen) setManual({ collapsed: true, narrow });
  }

  const toggleLabel = collapsed ? "Desplegar menú" : "Plegar menú";
  const state = collapsed === null ? undefined : collapsed ? "collapsed" : "expanded";

  return (
    <TooltipProvider>
      <div data-role={role} className="flow-shell grid min-h-screen grid-cols-[auto_minmax(0,1fr)]">
        {hasBar ? (
          <>
            <header
              className={cn(
                "flow-topbar fixed inset-x-0 top-0 z-30 hidden items-center gap-2 bg-nav-bg px-1.5 text-nav-fg",
                /* Con el menú abierto, tocar la barra fuera del botón llega al velo y lo cierra. */
                mobileOpen && "pointer-events-none",
              )}
            >
              <button
                ref={barToggleRef}
                type="button"
                aria-controls={sideId}
                aria-expanded={mobileOpen}
                title={mobileOpen ? "Plegar menú" : "Desplegar menú"}
                onClick={toggle}
                className="pointer-events-auto grid size-11 shrink-0 place-items-center rounded-sm transition-colors hover:bg-nav-hover focus-visible:-outline-offset-2 focus-visible:outline-accent"
              >
                <span className="relative">
                  <Menu aria-hidden="true" className="size-5.5" strokeWidth={1.8} />
                  <UnreadBadge count={unreadNotifications} />
                </span>
                <span className="sr-only">
                  {mobileOpen ? "Plegar menú" : "Desplegar menú"}
                  {unreadNotifications > 0 ? `, ${unreadLabel(unreadNotifications)}` : null}
                </span>
              </button>
              <span className="flex min-w-0 items-center gap-2.5 pl-1 text-[0.9375rem]">
                <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-sm bg-brand-tile">
                  <BrandMark className="size-5.5" />
                </span>
                <Wordmark className="text-nav-fg" fixClassName="text-nav-brand-fix" />
              </span>
            </header>
            {mobileOpen ? (
              <div
                aria-hidden="true"
                data-slot="menu-backdrop"
                onClick={() => {
                  setManual({ collapsed: true, narrow });
                  barToggleRef.current?.focus();
                }}
                className="fixed inset-0 z-20 cursor-pointer bg-overlay"
              />
            ) : null}
          </>
        ) : null}

        <aside
          id={sideId}
          aria-label="Menú lateral"
          data-state={state}
          className="flow-side bg-nav-bg text-nav-fg"
        >
          {/* El fondo (aside) se estira con toda la página; el contenido queda fijo a la altura visible. */}
          <div className="flow-side-inner sticky top-0 flex h-dvh flex-col gap-5 overflow-y-auto px-[min(0.75rem,3.75vw)] py-5">
          <div className="flow-side-top flex min-h-8 flex-wrap items-center justify-between gap-2">
            <div className="flow-side-brand flex max-w-full items-center gap-2.5 pl-2 text-[0.9375rem]">
              <span aria-hidden="true" className="grid size-8 max-w-full shrink-0 place-items-center rounded-sm bg-brand-tile">
                <BrandMark className="size-5.5" />
              </span>
              <Wordmark className="flow-side-label text-nav-fg" fixClassName="text-nav-brand-fix" />
            </div>
            <button
              ref={toggleRef}
              type="button"
              aria-controls={sideId}
              aria-expanded={collapsed === null ? undefined : !collapsed}
              aria-label={toggleLabel}
              title={toggleLabel}
              onClick={toggle}
              className="grid size-8 max-w-full shrink-0 place-items-center rounded-sm bg-nav-control text-nav-fg transition-colors hover:bg-nav-control-hover focus-visible:outline-accent"
            >
              <ChevronLeft aria-hidden="true" className="flow-side-chevron size-4.5 transition-transform" />
            </button>
          </div>

          <nav aria-label="Navegación principal">
            <ul className="flex flex-col gap-0.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isCurrent = item.id === activeSection;
                const isBell = item.id === "notifications";
                const baseTitle = item.available ? item.label : `${item.label} (próximamente)`;
                /* La atenuación de los enlaces no activos va en el icono y el texto, no en el contador (contraste AA). */
                const dim = cn("transition-opacity group-hover/link:opacity-100", isCurrent ? "opacity-100" : "opacity-82");
                const title = isBell ? `${item.label} · ${unreadLabel(unreadNotifications)}` : baseTitle;
                return (
                  <li key={item.id}>
                    <a
                      href={item.available ? item.href : "#"}
                      aria-disabled={item.available ? undefined : true}
                      aria-current={isCurrent ? "page" : undefined}
                      title={title}
                      onClick={(event) => onItemClick(event, item)}
                      className={cn(
                        "group/link flow-side-link flex items-center gap-3 rounded-sm px-3 py-2.25 text-nav-fg transition-[background-color] hover:bg-nav-hover focus-visible:outline-accent",
                        isCurrent && "bg-nav-active shadow-[inset_3px_0_0_var(--accent)]",
                        !item.available && "cursor-not-allowed",
                      )}
                    >
                      {isBell ? (
                        <span className="relative shrink-0">
                          <Icon aria-hidden="true" className={cn("size-5", dim)} strokeWidth={1.8} />
                          <UnreadBadge count={unreadNotifications} />
                        </span>
                      ) : (
                        <Icon aria-hidden="true" className={cn("size-5 shrink-0", dim)} strokeWidth={1.8} />
                      )}
                      <span className={cn("flow-side-label min-w-0 wrap-break-word", dim)}>{item.label}</span>
                      {isBell && unreadNotifications > 0 ? (
                        <span className="sr-only">, {unreadLabel(unreadNotifications)}</span>
                      ) : null}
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
          inert={mobileOpen}
          className="flex min-w-0 flex-col gap-7 px-[min(1rem,5vw)] pt-7 pb-12 outline-none min-[761px]:px-[min(2rem,4.3vw)]"
        >
          {children}
        </main>
      </div>
    </TooltipProvider>
  );
}
