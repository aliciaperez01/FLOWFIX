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
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <Button asChild variant="neo" size="icon-sm">
          <Link href={prevHref} aria-label={`${unit} anterior`}>
            <ChevronLeft aria-hidden="true" />
          </Link>
        </Button>
        <div>
          <p className="text-xs font-medium text-muted-foreground">Planificación</p>
          <h2 id={titleId} className="text-lg font-semibold text-text-strong">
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
      <div className="flex flex-wrap items-center gap-3">
        <PriorityScale />
        {tools}
      </div>
    </div>
  );
}
