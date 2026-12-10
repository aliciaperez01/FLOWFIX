"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { AlertCircle, ArrowUpRight, ChevronLeft } from "lucide-react";

import { AnnounceRelay } from "@/components/flow/action-announcer";
import { PriorityChip } from "@/components/flow/priority";
import { StatusBadge } from "@/components/flow/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { WorkOrderActions, WorkOrderDetailSections } from "@/components/work-orders/work-order-detail";
import {
  loadWorkOrderDetailAction,
  type WorkOrderDetailResult,
} from "@/lib/work-orders/detail-action";
import { formatDayLong, formatDayShort } from "@/lib/work-orders/dates";
import { CalendarDialogContext, type CalendarDialogApi } from "./calendar-context";
import { countLabel, type BoardDay } from "./day-labels";
import { DayHeader, EmptyDay, OrderList } from "./day-parts";

/* Qué muestra el modal: uno o varios días, una orden o una orden abierta desde ellos (con «volver»). */
type View = { dates?: string[]; orderId?: string };

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/*
 * Modal del calendario del panel (#41). Un único diálogo (vidrio, §6) para el
 * detalle de una orden y la planificación de un día; el detalle se pide al
 * abrir (Server Action con guard de admin), nunca por adelantado. Tras una
 * acción con éxito se recarga el detalle y la ruta (`router.refresh`: también
 * sirve en /planning, que las acciones no revalidan).
 */
export function CalendarDialogProvider({ days, children }: { days: BoardDay[]; children: ReactNode }) {
  const router = useRouter();
  const [view, setView] = useState<View | null>(null);
  const [result, setResult] = useState<WorkOrderDetailResult | null>(null);
  const [loading, startTransition] = useTransition();
  const request = useRef(0);
  const returnFocus = useRef<HTMLElement | null>(null);

  function load(id: string) {
    const current = ++request.current;
    startTransition(async () => {
      const next = await loadWorkOrderDetailAction(id);
      startTransition(() => {
        if (current === request.current) setResult(next);
      });
    });
  }

  const api: CalendarDialogApi = {
    openOrder(id, trigger) {
      if (!view) returnFocus.current = trigger ?? null;
      setResult(null);
      setView((prev) => ({ dates: prev?.dates, orderId: id }));
      load(id);
    },
    openDay(dates, trigger) {
      returnFocus.current = trigger ?? null;
      setView({ dates });
    },
  };

  function close() {
    request.current += 1;
    setView(null);
    setResult(null);
  }

  const shownDays = (view?.dates ?? []).map(
    (date) => days.find((item) => item.date === date) ?? { date, isToday: false, items: [] },
  );

  return (
    <CalendarDialogContext value={api}>
      {children}
      <Dialog open={view !== null} onOpenChange={(open) => (open ? null : close())}>
        <DialogContent
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] sm:max-w-2xl sm:p-6"
          onCloseAutoFocus={(event) => {
            const target = returnFocus.current;
            if (target?.isConnected) {
              event.preventDefault();
              target.focus();
            }
            returnFocus.current = null;
          }}
        >
          {view?.orderId ? (
            <OrderView
              key={view.orderId}
              id={view.orderId}
              result={result}
              loading={loading}
              backTo={view.dates}
              onBack={() => setView({ dates: view.dates })}
              onRetry={() => load(view.orderId as string)}
              onChanged={() => {
                load(view.orderId as string);
                router.refresh();
              }}
            />
          ) : view?.dates ? (
            <DayView key={view.dates.join()} days={shownDays} />
          ) : (
            /* Cerrándose: Radix exige un título mientras dura la animación de salida. */
            <DialogTitle className="sr-only">Calendario</DialogTitle>
          )}
        </DialogContent>
      </Dialog>
    </CalendarDialogContext>
  );
}

const SWAP = "grid min-w-0 gap-4 animate-in fade-in-0 duration-150";

function DayView({ days }: { days: BoardDay[] }) {
  const single = days.length === 1 ? days[0] : null;
  const total = days.reduce((sum, day) => sum + day.items.length, 0);

  return (
    <div className={SWAP}>
      <DialogHeader className="pr-10">
        <p className="text-xs font-medium text-muted-foreground">
          {single ? "Planificación del día" : "Órdenes en fin de semana"}
        </p>
        <DialogTitle>
          {single ? capitalize(formatDayLong(single.date)) : days.map((day) => formatDayShort(day.date)).join(" · ")}
        </DialogTitle>
        <DialogDescription>{countLabel(total)}</DialogDescription>
      </DialogHeader>
      {days.map((day) => (
        <section
          key={day.date}
          aria-label={formatDayLong(day.date)}
          className="flex flex-col gap-2 rounded-md p-2.5 neo-inset"
        >
          <DayHeader day={day} />
          {day.items.length > 0 ? <OrderList orders={day.items} /> : <EmptyDay />}
        </section>
      ))}
      {single ? (
        <Link
          href={`/planning?view=day&date=${single.date}`}
          className="inline-flex min-h-9 items-center gap-1.5 self-start rounded-sm text-sm text-struct underline-offset-2 hover:underline"
        >
          Ver en Planificación
          <ArrowUpRight aria-hidden="true" className="size-4" />
        </Link>
      ) : null}
    </div>
  );
}

function OrderView({
  id,
  result,
  loading,
  backTo,
  onBack,
  onRetry,
  onChanged,
}: {
  id: string;
  result: WorkOrderDetailResult | null;
  loading: boolean;
  backTo: string[] | undefined;
  onBack: () => void;
  onRetry: () => void;
  onChanged: () => void;
}) {
  const back = backTo ? (
    <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2 self-start">
      <ChevronLeft aria-hidden="true" />
      {backTo.length === 1 ? `Volver a ${formatDayShort(backTo[0])}` : "Volver al fin de semana"}
    </Button>
  ) : null;

  if (!result) {
    return (
      <div className={SWAP} aria-busy="true">
        {back}
        <DialogHeader className="pr-10">
          <DialogTitle>Cargando orden…</DialogTitle>
          <DialogDescription className="sr-only">Cargando el detalle de la orden.</DialogDescription>
        </DialogHeader>
        <div aria-hidden="true" className="flex flex-col gap-3">
          <span className="h-24 animate-pulse rounded-md bg-line/60" />
          <span className="h-40 animate-pulse rounded-md bg-line/60" />
        </div>
      </div>
    );
  }

  if (result.status !== "ok") {
    return (
      <div className={SWAP}>
        {back}
        <DialogHeader className="pr-10">
          <DialogTitle>No se pudo abrir la orden</DialogTitle>
          <DialogDescription className="flex items-start gap-2 text-err-fg">
            <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {result.message}
          </DialogDescription>
        </DialogHeader>
        {result.status === "error" ? (
          <Button variant="neo" size="sm" onClick={onRetry} disabled={loading} className="self-start">
            Reintentar
          </Button>
        ) : null}
      </div>
    );
  }

  const { order, history, technicians } = result;

  return (
    <div className={SWAP} aria-busy={loading || undefined}>
      {back}
      <DialogHeader className="pr-10">
        <p className="font-mono text-sm text-text-strong">{order.code}</p>
        <DialogTitle className="text-xl">{order.title}</DialogTitle>
        <DialogDescription className="sr-only">
          Detalle de la orden {order.code} de {order.client_name}.
        </DialogDescription>
        <div className="flex flex-wrap items-center gap-2">
          <PriorityChip priority={order.priority} />
          <StatusBadge status={order.status} />
        </div>
      </DialogHeader>

      <AnnounceRelay onAnnounce={onChanged}>
        <WorkOrderActions order={order} technicians={technicians} />
      </AnnounceRelay>

      <WorkOrderDetailSections order={order} history={history} layout="dialog" idPrefix={`dialog-${id}`} />

      <Link
        href={`/work-orders/${order.id}`}
        className="inline-flex min-h-9 items-center gap-1.5 self-start rounded-sm text-sm text-struct underline-offset-2 hover:underline"
      >
        Abrir la página de la orden
        <ArrowUpRight aria-hidden="true" className="size-4" />
      </Link>
    </div>
  );
}
