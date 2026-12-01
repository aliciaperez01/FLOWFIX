import { Check, CircleDashed, Clock, UserRound, X, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import type { WorkOrderStatus } from "@/types/work-order";

/* Estados de la orden (§6.3): siempre icono + texto, sin la escala de prioridad. */

export const STATUS_LABEL: Record<WorkOrderStatus, string> = {
  pending: "Pendiente",
  assigned: "Asignada",
  in_progress: "En curso",
  completed: "Completada",
  cancelled: "Cancelada",
};

const STATUS_STYLE: Record<WorkOrderStatus, { icon: LucideIcon; className: string }> = {
  pending: { icon: CircleDashed, className: "bg-line/80 text-text-strong" },
  assigned: { icon: UserRound, className: "bg-accent/38 text-text-strong" },
  in_progress: { icon: Clock, className: "bg-struct/22 text-text-strong" },
  completed: { icon: Check, className: "bg-ok-fg/18 text-ok-fg" },
  cancelled: {
    icon: X,
    className: "border border-line-strong bg-transparent text-muted-foreground line-through",
  },
};

export function StatusBadge({
  status,
  className,
}: {
  status: WorkOrderStatus;
  className?: string;
}) {
  const { icon: Icon, className: tone } = STATUS_STYLE[status];
  return (
    <span
      data-status={status}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-2 text-xs font-medium whitespace-nowrap",
        tone,
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-3 shrink-0" strokeWidth={2.25} />
      {STATUS_LABEL[status]}
    </span>
  );
}
