"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, FileDown } from "lucide-react";

import {
  CompactList,
  CompactRow,
  DetailField,
  DetailList,
  RowDialog,
  RowMeta,
  RowTrigger,
  useRowDialog,
} from "@/components/flow/compact-list";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/billing/money";
import type { BillingClientOption, QuoteRow, ServiceRow } from "@/lib/billing/queries";
import { formatDate } from "@/lib/work-orders/dates";
import { AcceptQuoteDialog, QuoteStatusDialog, type CreatedOrder } from "./quote-actions";
import { QuoteEditorDialog } from "./quote-editor-dialog";
import { QuoteStatusBadge } from "./quote-status-badge";
import { QuoteLinesTable, TotalsList } from "./quote-totals";

/*
 * Presupuestos (F-PRE-1, F-PRE-2) como lista compacta (#48): código y cliente,
 * estado, total y fecha. La fila abre el detalle con las acciones de su estado;
 * fuera de `draft` es de solo lectura. `initialQuoteId` (?quote=, #43) abre ese
 * presupuesto al cargar; al cerrarlo se quita de la URL para no reabrirlo.
 */
export function QuotesList({
  quotes,
  clients,
  services,
  initialQuoteId = null,
}: {
  quotes: QuoteRow[];
  clients: BillingClientOption[];
  services: ServiceRow[];
  initialQuoteId?: string | null;
}) {
  const dialog = useRowDialog(quotes);
  const [linkedId, setLinkedId] = useState(initialQuoteId);
  const quote = dialog.selected ?? (linkedId ? (quotes.find((item) => item.id === linkedId) ?? null) : null);
  const closeDialog = () => {
    dialog.close();
    if (linkedId) {
      setLinkedId(null);
      const url = new URL(window.location.href);
      url.searchParams.delete("quote");
      window.history.replaceState(window.history.state, "", url);
    }
  };
  /* Orden recién creada al aceptar: el enlace queda aquí aunque el presupuesto salga del filtro y el modal se cierre. */
  const [created, setCreated] = useState<CreatedOrder | null>(null);

  return (
    <>
      {created ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-ok-fg/40 bg-panel px-3 py-2 text-sm text-text-strong">
          <span>Orden {created.code} creada a partir del presupuesto.</span>
          <Button asChild variant="outline" size="sm">
            <Link href={`/work-orders/${created.id}`}>
              Ver orden {created.code}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
      ) : null}
      <CompactList label="Presupuestos" empty={quotes.length === 0 ? "No hay presupuestos con estos filtros." : null}>
        {quotes.map((item) => (
          <CompactRow
            key={item.id}
            className="grid-cols-1 @min-[13rem]:grid-cols-[minmax(0,1fr)_auto] @min-[30rem]:grid-cols-[minmax(0,2fr)_7rem_minmax(0,8rem)_6rem]"
          >
            <div className="min-w-0">
              <RowTrigger text={item.code} onOpen={(trigger) => dialog.open(item.id, trigger)} className="font-mono" />
              <RowMeta>{item.client_name}</RowMeta>
            </div>
            <span className="flex flex-col gap-0.5 @min-[13rem]:items-end @min-[13rem]:justify-self-end @min-[30rem]:block @min-[30rem]:justify-self-start">
              <QuoteStatusBadge status={item.status} />
              {/* En móvil el total va bajo el estado (el texto secundario se recorta). */}
              <span className="text-xs font-medium text-text-strong tabular-nums @min-[30rem]:hidden">
                <span className="sr-only">Total: </span>
                {formatMoney(item.amounts.total_cents)}
              </span>
            </span>
            <span className="hidden text-right text-sm font-medium text-text-strong tabular-nums @min-[30rem]:block">
              <span className="sr-only">Total: </span>
              {formatMoney(item.amounts.total_cents)}
            </span>
            <span className="hidden text-right text-xs text-muted-foreground tabular-nums @min-[30rem]:block">
              <span className="sr-only">Creado el </span>
              {formatDate(item.created_at)}
            </span>
          </CompactRow>
        ))}
      </CompactList>

      <RowDialog
        open={quote !== null}
        onClose={closeDialog}
        returnFocusRef={dialog.returnFocusRef}
        title={quote ? `${quote.code} · ${quote.client_name}` : "Presupuesto"}
        eyebrow={<p className="text-xs font-medium text-muted-foreground">Presupuesto</p>}
        description={quote ? `Detalle del presupuesto ${quote.code}.` : "Detalle del presupuesto."}
        badges={quote ? <QuoteStatusBadge status={quote.status} /> : null}
      >
        {quote ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <QuoteActions quote={quote} clients={clients} services={services} onAccepted={setCreated} />
              {/* F-PRE-4: vista imprimible en una pestaña nueva (allí, «Exportar PDF»). */}
              <Button asChild variant="outline" size="sm">
                <Link href={`/activity/quotes/${quote.id}/print`} target="_blank" rel="noopener">
                  <FileDown aria-hidden="true" />
                  Exportar PDF<span className="sr-only"> de {quote.code} (se abre en una pestaña nueva)</span>
                </Link>
              </Button>
            </div>
            <DetailList>
              <DetailField label="Cliente">{quote.client_name}</DetailField>
              <DetailField label="Creado">{formatDate(quote.created_at)}</DetailField>
              <DetailField label="Enviado">{formatDate(quote.sent_at)}</DetailField>
              <DetailField label={quote.status === "rejected" ? "Rechazado" : "Aceptado"}>
                {formatDate(quote.decided_at)}
              </DetailField>
              <DetailField label="Notas" wide>
                {quote.notes}
              </DetailField>
            </DetailList>
            <QuoteLinesTable lines={quote.lines} />
            <TotalsList amounts={quote.amounts} />
          </>
        ) : null}
      </RowDialog>
    </>
  );
}

/* Acciones según el estado (F-PRE-2): borrador → editar, enviar, rechazar; enviado → aceptar, rechazar. */
function QuoteActions({
  quote,
  clients,
  services,
  onAccepted,
}: {
  quote: QuoteRow;
  clients: BillingClientOption[];
  services: ServiceRow[];
  onAccepted: (order: CreatedOrder) => void;
}) {
  if (quote.status === "draft") {
    return (
      <div className="flex flex-wrap gap-2">
        <QuoteEditorDialog quote={quote} clients={clients} services={services} />
        <QuoteStatusDialog quote={quote} intent="send" />
        <QuoteStatusDialog quote={quote} intent="reject" />
      </div>
    );
  }
  if (quote.status === "sent") {
    return (
      <div className="flex flex-wrap gap-2">
        <AcceptQuoteDialog quote={quote} onAccepted={onAccepted} />
        <QuoteStatusDialog quote={quote} intent="reject" />
      </div>
    );
  }
  if (quote.status === "accepted" && quote.work_order) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <Link href={`/work-orders/${quote.work_order.id}`}>
            Ver orden {quote.work_order.code}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
    );
  }
  return <p className="text-sm text-muted-foreground">Presupuesto cerrado: solo lectura.</p>;
}
