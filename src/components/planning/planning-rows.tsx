"use client";

import { createContext, useContext, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { COLLAPSED_ROWS } from "@/lib/planning/board";
import { cn } from "@/lib/utils";

/*
 * Lista plegable de técnicos (#65) de las vistas Día y Técnico. El servidor
 * pinta todas las filas; las que pasan de 6 llevan la clase `EXTRA_ROW_CLASS`
 * (technician-card) y quedan ocultas (display: none, fuera del árbol de
 * accesibilidad) mientras el grupo está plegado. El estado vive en
 * `ExpandableRowsProvider`, que envuelve el calendario y la columna de
 * gráficos: un único «Ver todos (n)» / «Ver menos» (botón real con
 * `aria-expanded`) pliega a la vez las filas y la Disponibilidad.
 */
type ExpandApi = { expanded: boolean; total: number; toggle: () => void };

const ExpandContext = createContext<ExpandApi | null>(null);

/* Renderiza el contenedor (`className`: la rejilla calendario + gráficos), que lleva el estado en `data-expanded`. */
export function ExpandableRowsProvider({
  total,
  className,
  children,
}: {
  total: number;
  className?: string;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const collapsible = total > COLLAPSED_ROWS;

  return (
    <ExpandContext value={{ expanded, total, toggle: () => setExpanded((open) => !open) }}>
      <div data-expanded={expanded || !collapsible} className={cn("group/rows", className)}>
        {children}
      </div>
    </ExpandContext>
  );
}

/*
 * Fila del filtro (`toolbar`) con el botón de plegado a la derecha y, debajo,
 * la lista. `controls`: ids de las regiones que se pliegan (separados por espacio).
 */
export function ExpandableRows({
  controls,
  toolbar,
  children,
}: {
  controls: string;
  toolbar: React.ReactNode;
  children: React.ReactNode;
}) {
  const api = useContext(ExpandContext);
  const collapsible = api !== null && api.total > COLLAPSED_ROWS;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {toolbar}
        {collapsible ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={api.expanded}
            aria-controls={controls}
            onClick={api.toggle}
            className="ml-auto"
          >
            {api.expanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
            {api.expanded ? "Ver menos" : `Ver todos (${api.total})`}
          </Button>
        ) : null}
      </div>
      {children}
    </div>
  );
}
