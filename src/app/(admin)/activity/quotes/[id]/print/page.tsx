import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { PrintButton } from "@/components/billing/print-button";
import { QuoteLinesTable, TotalsList } from "@/components/billing/quote-totals";
import { requireRole } from "@/lib/auth/session";
import { getQuote } from "@/lib/billing/queries";
import { QUOTE_STATUS_LABEL } from "@/lib/billing/validation";
import { formatDate } from "@/lib/work-orders/dates";

type Props = { params: Promise<{ id: string }> };

/* Guard antes de leer; id no válido o inexistente → 404 sin datos (RN-05, RN-07). El título da nombre al PDF. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireRole("admin");
  const quote = await getQuote((await params).id);
  if (!quote) notFound();
  return { title: `Presupuesto ${quote.code}` };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/*
 * Vista imprimible de un presupuesto (F-PRE-4), solo admin. En pantalla lleva
 * «Exportar PDF» (window.print) y el enlace de vuelta; al imprimir (A4,
 * globals.css) se ocultan el menú y los controles ([data-print-hide]) y todo
 * pasa a negro sobre blanco. El estado va como texto, sin depender del color.
 */
export default async function QuotePrintPage({ params }: Props) {
  await requireRole("admin");
  const quote = await getQuote((await params).id);
  if (!quote) notFound();

  return (
    <div className="flex flex-col gap-6">
      <div data-print-hide className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/activity/quotes?quote=${quote.id}`}
          className="inline-flex min-h-11 items-center gap-2 text-sm text-struct hover:underline"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Presupuestos
        </Link>
        <PrintButton />
      </div>

      <article data-print-sheet className="flex flex-col gap-6 rounded-md border border-line bg-panel p-[min(1.5rem,7.5vw)]">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <p className="text-sm text-muted-foreground">Presupuesto</p>
            <h1 className="font-mono text-2xl font-semibold text-text-strong">{quote.code}</h1>
          </div>
          <p className="text-sm text-muted-foreground">FlowFix</p>
        </header>

        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
          <dt className="text-muted-foreground">Cliente</dt>
          <dd className="font-medium text-text-strong">{quote.client_name}</dd>
          <dt className="text-muted-foreground">Fecha</dt>
          <dd className="text-text-strong tabular-nums">{formatDate(quote.created_at)}</dd>
          <dt className="text-muted-foreground">Estado</dt>
          <dd className="text-text-strong">{QUOTE_STATUS_LABEL[quote.status]}</dd>
          {quote.notes ? (
            <>
              <dt className="text-muted-foreground">Notas</dt>
              <dd className="whitespace-pre-line text-text-strong">{quote.notes}</dd>
            </>
          ) : null}
        </dl>

        <QuoteLinesTable lines={quote.lines} />
        <TotalsList amounts={quote.amounts} />
      </article>
    </div>
  );
}
