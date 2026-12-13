"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { COLLAPSED_ROWS } from "@/lib/planning/board";

/*
 * Lista plegable de técnicos (#65) de las vistas Día y Técnico. El servidor
 * pinta todas las filas; las que pasan de 6 llevan la clase `EXTRA_ROW_CLASS` (technician-card)
 * y quedan ocultas (display: none, fuera del árbol de accesibilidad) mientras
 * el grupo está plegado. «Ver todos (n)» / «Ver menos» es un botón real con
 * `aria-expanded` que controla la región `controls`; va en la fila del
 * filtro (`toolbar`), encima de la lista, para no alargar la vista.
 */
export function ExpandableRows({
  total,
  controls,
  toolbar,
  children,
}: {
  /* Técnicos de la lista (filtrados); el botón solo aparece si pasan de 6. */
  total: number;
  controls: string;
  /* Filtro y nota de la vista: el botón se coloca a su derecha. */
  toolbar: React.ReactNode;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const collapsible = total > COLLAPSED_ROWS;

  return (
    <div data-expanded={expanded || !collapsible} className="group/rows flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {toolbar}
        {collapsible ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            aria-controls={controls}
            onClick={() => setExpanded((open) => !open)}
            className="ml-auto"
          >
            {expanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
            {expanded ? "Ver menos" : `Ver todos (${total})`}
          </Button>
        ) : null}
      </div>
      {children}
    </div>
  );
}
