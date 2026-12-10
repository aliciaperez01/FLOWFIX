"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/*
 * Campos de filtro plegables en móvil (#48): por debajo de md un botón
 * «Filtros» (con el número de filtros activos) abre un panel compacto; desde md
 * los campos se ven siempre, en una fila. Los chips de filtros activos quedan
 * fuera, visibles también con el panel cerrado.
 */
export function FiltersDisclosure({
  activeCount,
  className,
  children,
}: {
  activeCount: number;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="w-full justify-between md:hidden"
      >
        <span className="flex items-center gap-2">
          <SlidersHorizontal aria-hidden="true" />
          Filtros
          {activeCount > 0 ? (
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[0.6875rem] font-semibold text-primary-foreground tabular-nums">
              {activeCount}
              <span className="sr-only"> activos</span>
            </span>
          ) : null}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn("transition-transform duration-150 ease-out motion-reduce:transition-none", open && "rotate-180")}
        />
      </Button>
      <div id={panelId} className={open ? "block" : "hidden md:block"}>
        <div className={className}>{children}</div>
      </div>
    </>
  );
}
