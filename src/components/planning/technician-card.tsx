import { Coffee, Moon, Wrench, type LucideIcon } from "lucide-react";

import { TruncatedText } from "@/components/flow/truncated-text";
import type { PlanningRow, TechnicianState } from "@/lib/planning/board";
import { cn } from "@/lib/utils";

/* Filas que pasan de COLLAPSED_ROWS: ocultas mientras la lista está plegada (ExpandableRows). */
export const EXTRA_ROW_CLASS = "group-data-[expanded=false]/rows:hidden";

/* Estado del técnico en el día de referencia (#65): siempre icono + texto (§6.3). */
export const TECHNICIAN_STATE: Record<TechnicianState, { label: string; icon: LucideIcon; className: string }> = {
  working: { label: "Trabajando", icon: Wrench, className: "bg-struct/22 text-text-strong" },
  available: { label: "Disponible", icon: Coffee, className: "bg-ok-fg/18 text-ok-fg" },
  rest: { label: "Descanso", icon: Moon, className: "bg-line text-text-strong" },
};

export function TechnicianStateBadge({ state, className }: { state: TechnicianState; className?: string }) {
  const { label, icon: Icon, className: tone } = TECHNICIAN_STATE[state];
  return (
    <span
      data-state={state}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full py-px pr-2 pl-1.5 text-[0.6875rem] leading-4 font-medium whitespace-nowrap",
        tone,
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-3 shrink-0" strokeWidth={2.25} />
      {label}
    </span>
  );
}

/*
 * Cabecera de fila de las vistas Día y Técnico (#65): tarjeta del técnico con
 * nombre (y n.º de órdenes), debajo teléfono y especialidad, y a la derecha su
 * estado. «Sin asignar» e inactivos: solo nombre y n.º de órdenes.
 */
export function TechnicianCard({ row, count, className }: { row: PlanningRow; count: string; className?: string }) {
  const details = [row.phone, row.specialty].filter(Boolean).join(" · ");
  return (
    <div className={cn("flex w-full max-w-[22rem] items-center gap-2 pr-2", className)}>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-baseline gap-2 leading-4">
          <TruncatedText
            text={row.name}
            className={cn("text-xs font-bold", row.id === null ? "text-err-fg" : "text-text-strong")}
          />
          <span className="shrink-0 text-[0.6875rem] font-normal text-muted-foreground tabular-nums">
            {row.inactive ? "Inactivo · " : ""}
            {count}
          </span>
        </span>
        {row.state ? (
          <span className="truncate text-[0.625rem] leading-3 font-normal text-muted-foreground">
            {details || "Sin teléfono ni especialidad"}
          </span>
        ) : null}
      </div>
      {row.state ? <TechnicianStateBadge state={row.state} /> : null}
    </div>
  );
}
