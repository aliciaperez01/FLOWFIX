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
 * Nota de la fila del filtro: una sola línea que se recorta con «…» (texto
 * completo en title y para lectores de pantalla), para que la fila no crezca.
 */
export function PlanningNote({ children }: { children: React.ReactNode }) {
  const text = (Array.isArray(children) ? children : [children]).filter((part) => typeof part === "string").join("");
  return (
    <p title={text} className="min-w-0 flex-1 basis-0 truncate text-xs text-muted-foreground max-sm:basis-full">
      {children}
    </p>
  );
}

/* Escala de prioridad de las vistas Día y Técnico, en la fila del filtro (#65). */
export function PlanningLegend() {
  return <PriorityScale className="max-w-full shrink-0 [&>span:nth-child(2)]:w-12" />;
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
      <div className="flex min-w-0 items-center gap-2 @max-[16rem]:flex-wrap">
        <Button asChild variant="neo" size="icon-sm">
          <Link href={prevHref} aria-label={`${unit} anterior`}>
            <ChevronLeft aria-hidden="true" />
          </Link>
        </Button>
        <div className="min-w-0 @max-[16rem]:order-first @max-[16rem]:basis-full">
          <h2 id={titleId} className="text-base font-semibold text-text-strong">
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
      {/* Solo el selector de vista (#65): la escala de prioridad baja a la fila del filtro
          (PlanningLegend) para dejar margen y que la cabecera no se parta con títulos largos. */}
      <div className="flex max-w-full items-center">{tools}</div>
    </div>
  );
}
