import Link from "next/link";

import { BentoCard, BentoStat } from "@/components/flow/bento";
import { PriorityChip } from "@/components/flow/priority";
import { WorkOrderAssignDialog } from "@/components/work-orders/work-order-assign-dialog";
import type { PendingQueue } from "@/lib/dashboard/queries";
import { formatScheduled } from "@/lib/work-orders/dates";
import type { WorkOrderOption } from "@/lib/work-orders/queries";
import { cn } from "@/lib/utils";
import { TruncatedText } from "@/components/flow/truncated-text";

/*
 * Pendientes de asignar (§6.4): total y las 5 siguientes (urgentes primero,
 * luego por fecha) con «Asignar» (diálogo existente; la acción revalida el panel).
 */
export function PendingQueueCard({
  pending,
  technicians,
}: {
  pending: PendingQueue;
  technicians: WorkOrderOption[];
}) {
  const labelId = "pending-queue-label";

  return (
    <BentoCard span={2} aria-labelledby={labelId}>
      <BentoStat label="Pendientes de asignar" labelId={labelId} value={pending.total} />
      {pending.next.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay órdenes pendientes de asignar.</p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Siguientes órdenes pendientes">
          {pending.next.map((order) => (
            <li
              key={order.id}
              className={cn(
                /* ≤ 560px: título a todo el ancho y debajo chip · fecha · Asignar.
                   ≥ 561px: chip | título y fecha | Asignar. */
                "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1.5 rounded-sm py-2 pr-2 pl-3 neo-inset",
                order.priority === "urgent" && "outline-2 -outline-offset-2 outline-p-urgent",
              )}
            >
              <Link
                href={`/work-orders/${order.id}`}
                className="col-span-3 row-start-1 min-w-0 rounded-sm font-medium text-text-strong underline-offset-2 hover:text-struct hover:underline min-[561px]:col-span-1 min-[561px]:col-start-2"
              >
                <TruncatedText
                  multiline
                  text={`${order.client_name} · ${order.title}`}
                  className="line-clamp-2 min-[561px]:line-clamp-1"
                />
              </Link>
              <PriorityChip
                priority={order.priority}
                className="col-start-1 row-start-2 min-[561px]:row-span-2 min-[561px]:row-start-1"
              />
              <p className="col-start-2 row-start-2 text-xs text-muted-foreground tabular-nums">
                {formatScheduled(order.scheduled_start) ?? "Sin fecha"}
              </p>
              <div className="col-start-3 row-start-2 justify-self-end min-[561px]:row-span-2 min-[561px]:row-start-1">
                <WorkOrderAssignDialog
                  order={{ ...order, technician_id: null }}
                  technicians={technicians}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </BentoCard>
  );
}
