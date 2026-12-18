"use client";

import Link from "next/link";
import { Check, ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { TechnicianState } from "@/lib/planning/board";
import { cn } from "@/lib/utils";

type StateOption = TechnicianState | "all";

const STATE_FILTER_LABEL: Record<StateOption, string> = {
  all: "Todos",
  working: "Trabajando",
  available: "Disponible",
  rest: "Descanso",
};

/*
 * Filtro de técnicos por estado (#65, ahora desplegable) de las vistas Día
 * y Técnico. Las opciones son enlaces (`?status=`): se conserva al cambiar de
 * vista o de fecha. Panel neomórfico opaco: anula el vidrio del menú común solo aquí.
 */
export function PlanningStateFilter({
  current,
  hrefs,
}: {
  current: TechnicianState | null;
  hrefs: Record<StateOption, string>;
}) {
  const selected: StateOption = current ?? "all";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* El nombre accesible contiene el texto visible («Estado: Todos», WCAG 2.5.3). */}
        <Button
          variant="neo"
          size="sm"
          aria-label={`Filtrar técnicos por estado: ${STATE_FILTER_LABEL[selected]}`}
          className="group/state"
        >
          <span>
            <span className="text-muted-foreground">Estado:</span> {STATE_FILTER_LABEL[selected]}
          </span>
          <ChevronDown
            aria-hidden="true"
            className="transition-transform duration-150 ease-out group-data-[state=open]/state:rotate-180"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        sideOffset={8}
        collisionPadding={16}
        className="flex w-auto min-w-[max(var(--radix-dropdown-menu-trigger-width),11rem)] max-w-(--radix-dropdown-menu-content-available-width) flex-col gap-1 border-line! bg-surface! p-1.5 neo-raised! backdrop-filter-none!"
      >
        {(Object.keys(STATE_FILTER_LABEL) as StateOption[]).map((option) => {
          const active = option === selected;
          return (
            <DropdownMenuItem
              key={option}
              asChild
              className={cn(
                "min-h-9 cursor-pointer justify-between gap-3 px-2.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid! focus-visible:outline-struct",
                active && "font-medium text-text-strong neo-inset",
              )}
            >
              <Link href={hrefs[option]} aria-current={active ? "page" : undefined}>
                {STATE_FILTER_LABEL[option]}
                {active ? <Check aria-hidden="true" /> : null}
              </Link>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
