"use client";

import { AlertTriangle } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { entryTime, FreeSlot, PlanOrderCard, timeRange } from "@/components/planning/plan-items";
import type { TechnicianCell } from "@/lib/planning/board";
import { busyOnDay } from "@/lib/planning/charts";
import { shiftText } from "@/lib/shifts/shifts";
import { formatDayLong } from "@/lib/work-orders/dates";
import { cn } from "@/lib/utils";

const countLabel = (n: number) => (n === 1 ? "1 orden" : `${n} órdenes`);
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/*
 * Celda compacta de la vista Técnico (#65): solo el n.º de órdenes (o
 * «Descanso») y una barra con la ocupación del turno. Urgentes: borde rojo e
 * icono. El detalle (turno, órdenes con hora, «En proceso», huecos libres) va
 * en el tooltip y en un modal al pulsar; cada orden enlaza con su detalle.
 * Botón real con aria-label completo. `showShift`: false en «Sin asignar» e
 * inactivos (sin turno ni barra).
 */
export function TechnicianDayCell({
  cell,
  name,
  showShift,
}: {
  cell: TechnicianCell;
  name: string;
  showShift: boolean;
}) {
  const day = formatDayLong(cell.date);
  const busy = showShift ? busyOnDay(cell.date, cell.orders, cell.shift) : null;
  const percent = busy ? Math.round((busy.busyMinutes / busy.shiftMinutes) * 100) : null;
  const urgent = cell.orders.some((order) => order.priority === "urgent");
  const shift = showShift ? (cell.shift ? `Turno de ${shiftText(cell.shift).toLowerCase()}` : "Descanso") : null;
  const resting = showShift && !cell.shift;
  const label = resting && cell.orders.length === 0 ? "Descanso" : countLabel(cell.orders.length);

  const lines = [
    shift,
    ...cell.orders.map(
      (order) =>
        `${order.continued ? "En proceso · " : ""}${entryTime(order)} ${order.client_name} (${order.code})${
          order.priority === "urgent" ? " · URGENTE" : ""
        }`,
    ),
    ...cell.slots.map((slot) => `Libre ${timeRange(slot.start, slot.end)}`),
  ].filter((line): line is string => Boolean(line));
  const ariaLabel = `${name}, ${day}: ${[
    shift,
    countLabel(cell.orders.length),
    percent !== null ? `${percent} % del turno ocupado` : null,
    urgent ? "incluye urgentes" : null,
  ]
    .filter(Boolean)
    .join(", ")}. Ver detalle`;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          title={lines.join("\n")}
          aria-label={ariaLabel}
          data-urgent={urgent || undefined}
          className={cn(
            "flex w-full min-w-0 flex-col gap-1 rounded-sm px-1.5 py-1 text-left neo-inset transition-colors hover:bg-hover-row focus-visible:ring-3 focus-visible:ring-accent/55",
            /* Urgentes: borde rojo (§6.3); el resto, sin contorno (el foco usa el anillo). */
            urgent ? "outline-2 -outline-offset-2 outline-p-urgent" : "outline-none",
          )}
        >
          <span className="flex min-w-0 items-center gap-1 text-[0.625rem] leading-3.5 whitespace-nowrap tabular-nums">
            {urgent ? <AlertTriangle aria-hidden="true" className="size-3 shrink-0 text-err-fg" /> : null}
            <span className={cn("truncate", cell.orders.length > 0 ? "font-semibold text-text-strong" : "text-muted-foreground")}>
              {label}
            </span>
          </span>
          <span aria-hidden="true" className="block h-1 overflow-hidden rounded-full bg-line">
            {percent !== null ? (
              <span
                className="block h-full bg-[linear-gradient(90deg,var(--struct),var(--accent))]"
                style={{ width: `${Math.max(percent, 0)}%` }}
              />
            ) : null}
          </span>
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{name}</DialogTitle>
          <DialogDescription>
            {capitalize(day)}
            {shift ? ` · ${shift}` : ""}
            {percent !== null ? ` · ${percent} % ocupado` : ""}
          </DialogDescription>
        </DialogHeader>
        {cell.orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay órdenes este día.</p>
        ) : (
          <ul aria-label="Órdenes del día" className="flex flex-col gap-1.5">
            {cell.orders.map((order) => (
              <li key={order.id} className="flex min-h-7">
                <PlanOrderCard order={order} wrap className="w-full py-0.5 text-xs" />
              </li>
            ))}
          </ul>
        )}
        {cell.slots.length > 0 ? (
          <ul aria-label="Huecos libres" className="flex flex-wrap gap-1.5">
            {cell.slots.map((slot) => (
              <li key={slot.start} className="flex min-h-6 max-w-full">
                <FreeSlot slot={slot} wrap />
              </li>
            ))}
          </ul>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
