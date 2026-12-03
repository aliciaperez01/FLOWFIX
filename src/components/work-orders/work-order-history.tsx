import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";

import { StatusBadge } from "@/components/flow/status-badge";
import { formatScheduled } from "@/lib/work-orders/dates";
import type { WorkOrderHistoryEntry } from "@/types/work-order";

function Change({ from, to }: { from: ReactNode; to: ReactNode }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {from}
      <ArrowRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="sr-only">a</span>
      {to}
    </span>
  );
}

const NO_TECHNICIAN = <span className="text-muted-foreground">Sin técnico</span>;

/*
 * Historial de una orden (F-OT-6, RN-04): línea de tiempo de solo lectura, de
 * la más antigua a la más reciente, con fechas en la zona de la aplicación
 * (ARCHITECTURE §4). Los nombres ya llegan resueltos según quién mira.
 */
export function WorkOrderHistory({ entries }: { entries: WorkOrderHistoryEntry[] }) {
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">Sin cambios registrados.</p>;
  }

  return (
    <ol className="flex flex-col" aria-label="Cambios de la orden, del más antiguo al más reciente">
      {entries.map((entry, index) => {
        const isLast = index === entries.length - 1;
        const statusChanged = entry.from_status !== entry.to_status;
        return (
          <li key={entry.id} data-history-entry className="relative flex gap-3 pb-4 last:pb-0">
            <span aria-hidden="true" className="flex flex-col items-center">
              <span className="mt-1.5 size-2.5 shrink-0 rounded-full border-2 border-struct bg-panel" />
              {isLast ? null : <span className="w-px flex-1 bg-line" />}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <p className="text-xs text-muted-foreground tabular-nums">
                <time dateTime={entry.created_at}>{formatScheduled(entry.created_at)}</time>
                {" · "}
                <span>
                  por <span className="font-medium text-text-strong">{entry.author}</span>
                </span>
              </p>

              {entry.from_status === null ? (
                <p className="flex flex-wrap items-center gap-1.5 text-sm text-text-strong">
                  Creada como <StatusBadge status={entry.to_status} />
                </p>
              ) : statusChanged ? (
                <p className="flex flex-wrap items-center gap-1.5 text-sm text-text-strong">
                  <span>Estado:</span>
                  <Change
                    from={<StatusBadge status={entry.from_status} />}
                    to={<StatusBadge status={entry.to_status} />}
                  />
                </p>
              ) : null}

              {entry.technician_changed ? (
                <p className="flex flex-wrap items-center gap-1.5 text-sm text-text-strong">
                  <span>Técnico:</span>
                  {entry.from_status === null ? (
                    <span>{entry.to_technician ?? NO_TECHNICIAN}</span>
                  ) : (
                    <Change
                      from={<span>{entry.from_technician ?? NO_TECHNICIAN}</span>}
                      to={<span>{entry.to_technician ?? NO_TECHNICIAN}</span>}
                    />
                  )}
                </p>
              ) : null}

              {entry.note ? (
                <p className="text-sm whitespace-pre-line text-text-strong">{entry.note}</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
