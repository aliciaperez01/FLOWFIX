import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";

import { FiltersDisclosure } from "@/components/flow/filters-disclosure";
import { TruncatedText } from "@/components/flow/truncated-text";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/*
 * Controles de filtro comunes (Issue #40): Clientes, Técnicos, Usuarios,
 * Órdenes, Actividad, Tareas pendientes y Planificación.
 *
 * - Los filtros son formularios GET (o enlaces): el estado vive en la URL, se
 *   puede compartir y funciona sin JavaScript. Controles nativos para que el
 *   valor viaje en el formulario.
 * - Panel con neo suave (elevado, no hundido) y campos minimalistas dentro.
 * - Bajo los campos, si hay filtros distintos del valor por defecto: contador,
 *   un chip por filtro (enlace que lo quita) y «Quitar filtros».
 *   Los chips no repiten las etiquetas de los campos como aria-label, para no
 *   interferir con getByLabel ni con los nombres de los botones.
 */

/* Filtro activo: `key` es el parámetro de URL y `param` su valor en la URL. */
export type ActiveFilter = {
  key: string;
  label: string;
  value: string;
  param: string;
};

/* 2026-12-03 → 03/12/2026 (la fecha del filtro ya es un día, sin zona). */
export function formatFilterDay(day: string) {
  const [year, month, date] = day.split("-");
  return `${date}/${month}/${year}`;
}

const FIELD_CLASS =
  "h-9 w-full min-w-0 rounded-sm border border-input bg-panel text-sm text-text-strong transition-[border-color,box-shadow] outline-none hover:border-struct focus-visible:border-struct focus-visible:ring-3 focus-visible:ring-accent/55";

export function FilterBar({
  action,
  label,
  submitLabel,
  active,
  fieldsClassName,
  submitClassName,
  className,
  collapsible = false,
  children,
}: {
  action: string;
  /* Nombre accesible del formulario (role="search"). */
  label: string;
  submitLabel: "Buscar" | "Filtrar";
  active: readonly ActiveFilter[];
  fieldsClassName?: string;
  submitClassName?: string;
  className?: string;
  /* Listas compactas (#48): en móvil los campos se pliegan tras un botón «Filtros». */
  collapsible?: boolean;
  children: ReactNode;
}) {
  const fieldsClass = cn("flex flex-wrap items-end gap-3", fieldsClassName);
  const fields = (
    <>
      {children}
      <Button type="submit" variant="outline" className={cn("self-end", submitClassName)}>
        <Search aria-hidden="true" />
        {submitLabel}
      </Button>
    </>
  );

  return (
    <form
      method="get"
      action={action}
      role="search"
      aria-label={label}
      className={cn("flex min-w-0 flex-col gap-3 rounded-md bg-surface p-[min(0.75rem,3.75vw)] neo-soft", className)}
    >
      {collapsible ? (
        <FiltersDisclosure activeCount={active.length} className={fieldsClass}>
          {fields}
        </FiltersDisclosure>
      ) : (
        <div className={fieldsClass}>{fields}</div>
      )}
      <ActiveFilters action={action} active={active} />
    </form>
  );
}

/* Contador, chips y «Quitar filtros». No se pinta si no hay filtros activos. */
function ActiveFilters({ action, active }: { action: string; active: readonly ActiveFilter[] }) {
  if (active.length === 0) return null;

  // Quitar un filtro conserva los demás y vuelve a la primera página.
  const hrefWithout = (key: string) => {
    const params = new URLSearchParams();
    for (const filter of active) {
      if (filter.key !== key) params.set(filter.key, filter.param);
    }
    const query = params.toString();
    return query ? `${action}?${query}` : action;
  };

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
      <p className="flex items-center gap-1.5 text-xs font-medium text-text-strong">
        <SlidersHorizontal aria-hidden="true" className="size-3.5 text-muted-foreground" />
        <span
          aria-hidden="true"
          className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[0.6875rem] font-semibold text-primary-foreground tabular-nums"
        >
          {active.length}
        </span>
        <span>{active.length === 1 ? "filtro activo" : "filtros activos"}</span>
        <span className="sr-only">{`: ${active.length}`}</span>
      </p>
      <ul className="flex min-w-0 flex-wrap items-center gap-1.5">
        {active.map((filter) => (
          <li key={filter.key} className="min-w-0">
            <FilterChip href={hrefWithout(filter.key)} label={filter.label} value={filter.value} />
          </li>
        ))}
      </ul>
      <Button asChild variant="ghost" size="sm" className="ml-auto">
        <Link href={action}>Quitar filtros</Link>
      </Button>
    </div>
  );
}

/* Chip de filtro activo: enlace que quita ese filtro. */
function FilterChip({ href, label, value }: { href: string; label: string; value: string }) {
  return (
    <Link
      href={href}
      title={`Quitar filtro: ${label}`}
      className="group/chip flex h-7 max-w-[min(16rem,100%)] min-w-0 items-center gap-1 rounded-full border border-line-strong bg-panel pr-1.5 pl-2.5 text-xs text-text-strong transition-[border-color,background-color,transform] duration-150 ease-out hover:border-struct active:scale-[0.97]"
    >
      <span className="sr-only">Quitar filtro </span>
      <span className="shrink-0 text-muted-foreground">{label}:</span>
      <TruncatedText text={value} className="font-medium" side="bottom" />
      <X
        aria-hidden="true"
        className="size-3.5 shrink-0 rounded-full text-muted-foreground transition-colors group-hover/chip:text-text-strong"
      />
    </Link>
  );
}

export function FilterField({
  id,
  label,
  className,
  children,
}: {
  id: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

/* Buscador (type="search": rol searchbox; nombre accesible = su etiqueta). */
export function FilterSearch({
  id,
  name = "q",
  defaultValue,
  placeholder,
}: {
  id: string;
  name?: string;
  defaultValue: string;
  placeholder: string;
}) {
  return (
    <div className="relative">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        id={id}
        name={name}
        type="search"
        defaultValue={defaultValue}
        placeholder={placeholder}
        maxLength={100}
        className="pl-8"
      />
    </div>
  );
}

/* Select nativo con flecha propia (el valor viaja en el formulario). */
export function FilterSelect({
  id,
  name,
  defaultValue,
  children,
}: {
  id: string;
  name: string;
  defaultValue: string;
  children: ReactNode;
}) {
  return (
    <div className="relative">
      <select
        id={id}
        name={name}
        defaultValue={defaultValue}
        className={cn(FIELD_CLASS, "appearance-none truncate pr-8 pl-2.5")}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  );
}

export function FilterDate({ id, name, defaultValue }: { id: string; name: string; defaultValue: string }) {
  return <Input id={id} name={name} type="date" defaultValue={defaultValue} />;
}

/*
 * Control segmentado con enlaces (§6.4): contenedor neo hundido y opción
 * activa en neo suave, con aria-current="page".
 */
export function SegmentedLinks({
  label,
  items,
  size = "md",
  fullWidth = false,
  listClassName,
}: {
  label: string;
  items: readonly { key: string; href: string; label: string; current: boolean }[];
  /* Ajustes del contenedor (p. ej. rejilla 2×2 en móvil, #65). */
  listClassName?: string;
  /* lg: 44px de alto (objetivo táctil en móvil); sm: 32px y texto xs (filas de filtros secundarias, #65). */
  size?: "sm" | "md" | "lg";
  /* A todo el ancho en móvil (≥ 640px vuelve a su ancho). */
  fullWidth?: boolean;
}) {
  return (
    <nav aria-label={label}>
      <ul
        className={cn(
          /* flex-wrap: si no caben (320px), pasan a otra línea en vez de desbordar. */
          "flex-wrap gap-1 rounded-md p-1 neo-inset",
          fullWidth ? "flex w-full sm:inline-flex sm:w-auto" : "inline-flex",
          listClassName,
        )}
      >
        {items.map((item) => (
          <li key={item.key} className={cn(fullWidth && "flex-1 sm:flex-none")}>
            <Link
              href={item.href}
              aria-current={item.current ? "page" : undefined}
              className={cn(
                "flex items-center justify-center rounded-sm text-sm text-muted-foreground transition-[color,background-color,box-shadow,transform] duration-150 ease-out hover:text-text-strong active:scale-[0.97]",
                size === "lg" ? "min-h-11" : size === "sm" ? "min-h-8 text-xs" : "min-h-9",
                /* A todo el ancho los segmentos se reparten el espacio: menos padding en móvil para que quepan. */
                fullWidth ? "px-2 sm:px-3.5" : size === "lg" ? "px-4" : size === "sm" ? "px-2.5" : "px-3.5",
                item.current && "bg-surface font-medium text-text-strong neo-soft",
              )}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
