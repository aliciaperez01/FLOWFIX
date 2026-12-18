"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { CalendarCheck, Clock, Coffee, type LucideIcon } from "lucide-react";

import { BentoCard, BentoStat } from "@/components/flow/bento";
import { CollapseToggle } from "@/components/flow/collapse-toggle";
import {
  CompactList,
  CompactRow,
  RowDialog,
  RowTrigger,
  useRowDialog,
} from "@/components/flow/compact-list";
import { PRIORITY_VAR } from "@/components/flow/priority";
import { StatusBadge } from "@/components/flow/status-badge";
import { TruncatedText } from "@/components/flow/truncated-text";
import { entryTime, InProcessTag, orderDescription } from "@/components/planning/plan-items";
import type { TechnicianDay, TechnicianDayState } from "@/lib/dashboard/queries";
import { COLLAPSED_ROWS } from "@/lib/planning/board";
import { formatDayLong } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";

/* Estado del técnico hoy: siempre icono + texto (§6.3). */
const STATE: Record<TechnicianDayState, { label: string; icon: LucideIcon; className: string }> = {
  in_progress: { label: "En curso", icon: Clock, className: "bg-struct/22 text-text-strong" },
  assigned: { label: "Asignada", icon: CalendarCheck, className: "bg-accent/38 text-text-strong" },
  free: { label: "Libre", icon: Coffee, className: "bg-ok-fg/18 text-ok-fg" },
};

function StateBadge({ state }: { state: TechnicianDayState }) {
  const { label, icon: Icon, className } = STATE[state];
  return (
    <span
      data-state={state}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-2 text-xs font-medium whitespace-nowrap",
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-3 shrink-0" strokeWidth={2.25} />
      {label}
    </span>
  );
}

const ordersLabel = (count: number) => (count === 1 ? "1 orden" : `${count} órdenes`);

/*
 * Técnicos en jornada hoy (§6.4, #51): una fila por técnico activo con turno hoy (#65; patrón
 * `compact-list`, #48) con nombre, estado y n.º de órdenes de hoy. La fila
 * abre un modal con sus órdenes del día; cada una enlaza con su detalle
 * (`/work-orders/[id]`). Con más de 6, plegada a 6 con «Ver todos (n)» (§6.4, #64).
 */
export function TechniciansTodayCard({ technicians, today }: { technicians: TechnicianDay[]; today: string }) {
  const labelId = "technicians-today-label";
  const dialog = useRowDialog(technicians);
  const selected = dialog.selected;
  const working = technicians.filter((technician) => technician.state !== "free").length;
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const collapsible = technicians.length > COLLAPSED_ROWS;
  const visible = expanded || !collapsible ? technicians : technicians.slice(0, COLLAPSED_ROWS);

  return (
    <BentoCard aria-labelledby={labelId}>
      <BentoStat
        label="Técnicos en jornada hoy"
        labelId={labelId}
        value={
          <>
            {working}
            <span className="text-sm font-medium text-muted-foreground"> de {technicians.length}</span>
          </>
        }
      />
      <CompactList
        id={listId}
        label="Técnicos activos hoy"
        empty={technicians.length === 0 ? "Ningún técnico tiene turno hoy." : null}
      >
        {visible.map((technician) => (
          <CompactRow
            key={technician.id}
            data-technician-id={technician.id}
            className="grid-cols-[auto_minmax(0,1fr)] @min-[26rem]:grid-cols-[minmax(0,1fr)_auto_auto]"
          >
            {/* Lista < 26rem (@container): nombre en su línea; debajo, estado y n.º de órdenes. */}
            <RowTrigger
              text={technician.name}
              onOpen={(trigger) => dialog.open(technician.id, trigger)}
              className="col-span-2 @min-[26rem]:col-span-1"
            />
            <StateBadge state={technician.state} />
            <span className="justify-self-end text-right text-xs @min-[26rem]:w-16 @min-[26rem]:justify-self-auto text-muted-foreground tabular-nums">
              {ordersLabel(technician.orders.length)}
            </span>
          </CompactRow>
        ))}
      </CompactList>
      {collapsible ? (
        <CollapseToggle
          expanded={expanded}
          total={technicians.length}
          controls={listId}
          onToggle={() => setExpanded((open) => !open)}
        />
      ) : null}

      <RowDialog
        open={selected !== null}
        onClose={dialog.close}
        returnFocusRef={dialog.returnFocusRef}
        title={selected?.name ?? ""}
        eyebrow={<p className="text-xs font-medium text-muted-foreground">{formatDayLong(today)}</p>}
        description={selected ? `Órdenes de hoy de ${selected.name}: ${ordersLabel(selected.orders.length)}.` : ""}
        badges={
          selected ? (
            <>
              <StateBadge state={selected.state} />
              <span className="text-xs text-muted-foreground tabular-nums">{ordersLabel(selected.orders.length)}</span>
            </>
          ) : null
        }
      >
        {selected ? (
          <CompactList label={`Órdenes de hoy de ${selected.name}`} empty={selected.orders.length === 0 ? "Sin órdenes hoy." : null}>
            {selected.orders.map((order) => (
              <CompactRow
                key={order.id}
                data-order-id={order.id}
                urgent={order.priority === "urgent"}
                className={cn(
                  "grid-cols-[minmax(0,1fr)_auto] border-l-4 border-(--p)",
                  PRIORITY_VAR[order.priority],
                )}
              >
                <Link
                  href={`/work-orders/${order.id}`}
                  aria-label={`Ver orden: ${orderDescription(order)}`}
                  className="block min-w-0 rounded-sm text-left text-sm font-medium text-text-strong group-hover:text-struct after:absolute after:inset-0 after:rounded-sm after:content-['']"
                >
                  <TruncatedText aria-hidden text={order.title} className="relative z-1" />
                </Link>
                <StatusBadge status={order.status} className="row-span-2" />
                <span aria-hidden="true" className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                  {order.continued ? <InProcessTag /> : null}
                  <span className="whitespace-nowrap tabular-nums">{entryTime(order)}</span>
                  <span className="min-w-0 truncate">· {order.client_name}</span>
                </span>
              </CompactRow>
            ))}
          </CompactList>
        ) : null}
      </RowDialog>
    </BentoCard>
  );
}
