import { TriangleAlert } from "lucide-react";

import { cn } from "@/lib/utils";
import type { WorkOrderPriority } from "@/types/work-order";

/*
 * Prioridad (§6.3): escala verde → rojo, siempre color + forma + texto.
 * El texto va en --text-strong; el color solo en el punto o el tinte.
 */

export const PRIORITY_LABEL: Record<WorkOrderPriority, string> = {
  low: "Baja",
  medium: "Media",
  high: "Alta",
  urgent: "Urgente",
};

/* Asigna --p al token de la prioridad; lo usan el punto, el tinte y la franja. */
export const PRIORITY_VAR: Record<WorkOrderPriority, string> = {
  low: "[--p:var(--p-low)]",
  medium: "[--p:var(--p-med)]",
  high: "[--p:var(--p-high)]",
  urgent: "[--p:var(--p-urgent)]",
};

type PriorityProps = {
  priority: WorkOrderPriority;
  className?: string;
};

/* Etiqueta con punto: colas, modales y tarjetas. */
export function PriorityChip({ priority, className }: PriorityProps) {
  return (
    <span
      data-priority={priority}
      className={cn(
        "tint-p inline-flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-2 text-xs font-semibold whitespace-nowrap text-text-strong",
        PRIORITY_VAR[priority],
        className,
      )}
    >
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-(--p)" />
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

/*
 * Punto + texto: celdas de tabla. La urgente muestra icono de aviso
 * y «URGENTE» en --err-fg (§6.3).
 */
export function PriorityDot({ priority, className }: PriorityProps) {
  if (priority === "urgent") {
    return (
      <span
        data-priority={priority}
        className={cn(
          "inline-flex items-center gap-1.5 text-xs font-bold tracking-wide whitespace-nowrap text-err-fg uppercase",
          className,
        )}
      >
        <TriangleAlert aria-hidden="true" className="size-3.5 shrink-0" />
        {PRIORITY_LABEL[priority]}
      </span>
    );
  }

  return (
    <span
      data-priority={priority}
      className={cn(
        "inline-flex items-center gap-2 text-xs font-medium whitespace-nowrap text-text-strong",
        PRIORITY_VAR[priority],
        className,
      )}
    >
      <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-(--p)" />
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

/* Leyenda de la escala (verde → rojo) con texto en los extremos. */
export function PriorityScale({ className }: { className?: string }) {
  return (
    <div
      role="img"
      aria-label="Escala de prioridad de baja (verde) a urgente (rojo)"
      className={cn("flex items-center gap-2 text-xs text-muted-foreground", className)}
    >
      <span>Baja</span>
      <span className="h-1.5 w-30 rounded-full bg-[linear-gradient(90deg,var(--p-low),var(--p-med),var(--p-high),var(--p-urgent))]" />
      <span>Urgente</span>
    </div>
  );
}
