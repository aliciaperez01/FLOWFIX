"use client";

import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

/*
 * Botón del plegado a 6 (§6.4, #64) para bloques del panel: «Ver todos (n)» /
 * «Ver menos», botón real con `aria-expanded` y `aria-controls` (id de la lista).
 * Mismo aspecto que el de «En curso ahora». Solo se pinta si hay algo que plegar.
 */
export function CollapseToggle({
  expanded,
  total,
  controls,
  onToggle,
}: {
  expanded: boolean;
  total: number;
  controls: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onToggle}
      className="inline-flex min-h-9 items-center gap-1.5 self-start rounded-sm px-1 text-xs font-semibold text-struct hover:underline"
    >
      {expanded ? "Ver menos" : `Ver todos (${total})`}
      <ChevronDown
        aria-hidden="true"
        className={cn("size-4 transition-transform duration-200 ease-out", expanded && "rotate-180")}
      />
    </button>
  );
}
