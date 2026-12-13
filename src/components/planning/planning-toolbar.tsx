import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { SegmentedLinks } from "@/components/flow/filters";
import { PriorityScale } from "@/components/flow/priority";
import { Button } from "@/components/ui/button";
import type { PlanningView } from "@/lib/planning/board";

const VIEW_LABEL: Record<PlanningView, string> = {
  day: "Día",
  week: "Semana",
  technician: "Técnico",
};

/* Selector Día / Semana / Técnico como enlaces (`?view=`): se comparte y funciona sin JavaScript. */
export function PlanningViewSwitch({
  view,
  hrefs,
}: {
  view: PlanningView;
  hrefs: Record<PlanningView, string>;
}) {
  return (
    <SegmentedLinks
      label="Vista de planificación"
      items={(Object.keys(VIEW_LABEL) as PlanningView[]).map((option) => ({
        key: option,
        href: hrefs[option],
        label: VIEW_LABEL[option],
        current: option === view,
      }))}
    />
  );
}

/*
 * Cabecera de las vistas Día y Técnico, con la misma estructura que la de la
 * Semana: anterior/siguiente, título, volver a hoy, leyenda y selector.
 * Compacta (#42): título en text-base y escala corta para caber en una línea
 * a 1280 con la columna lateral de gráficos.
 */
export function PlanningToolbar({
  titleId,
  title,
  unit,
  prevHref,
  nextHref,
  reset,
  tools,
}: {
  titleId: string;
  title: string;
  unit: "Día" | "Semana";
  prevHref: string;
  nextHref: string;
  /* Enlace a hoy / esta semana; null si ya se está viendo. */
  reset: { href: string; label: string } | null;
  tools: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="flex items-center gap-2">
        <Button asChild variant="neo" size="icon-sm">
          <Link href={prevHref} aria-label={`${unit} anterior`}>
            <ChevronLeft aria-hidden="true" />
          </Link>
        </Button>
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">Planificación</p>
          <h2 id={titleId} className="text-base font-semibold text-text-strong min-[561px]:whitespace-nowrap">
            {title}
          </h2>
        </div>
        <Button asChild variant="neo" size="icon-sm">
          <Link href={nextHref} aria-label={`${unit} siguiente`}>
            <ChevronRight aria-hidden="true" />
          </Link>
        </Button>
        {reset ? (
          <Button asChild variant="ghost" size="sm">
            <Link href={reset.href}>{reset.label}</Link>
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {/* Escala más corta (#42): así la cabecera cabe en una línea junto a la columna de gráficos. */}
        <PriorityScale className="[&>span:nth-child(2)]:w-14" />
        {tools}
      </div>
    </div>
  );
}
