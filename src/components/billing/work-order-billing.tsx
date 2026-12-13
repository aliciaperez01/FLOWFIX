import Link from "next/link";

import type { ServiceRow, WorkOrderBilling } from "@/lib/billing/queries";
import { QuoteLinesTable, TotalsList } from "./quote-totals";
import { WorkOrderLinesDialog } from "./work-order-lines-dialog";

/*
 * «Servicios e importe» del detalle de orden del admin (F-OT-7). Solo admin
 * (RN-07): la página la monta tras requireRole('admin') y getWorkOrderBilling
 * vuelve a comprobarlo. Editable mientras la orden no esté completada ni
 * cancelada; en esas, solo lectura (la BD lo garantiza, #56).
 */
export function WorkOrderBillingSection({
  order,
  billing,
  services,
  idPrefix = "work-order",
}: {
  order: { id: string; code: string; status: string; client_id: string };
  billing: WorkOrderBilling;
  services: ServiceRow[];
  idPrefix?: string;
}) {
  const headingId = `${idPrefix}-billing-heading`;
  const editable = order.status !== "completed" && order.status !== "cancelled";

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3 rounded-md border border-line bg-panel p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 id={headingId} className="text-base font-semibold text-text-strong">
            Servicios e importe
          </h2>
          {billing.quote ? (
            <p className="text-sm text-muted-foreground">
              Desde el presupuesto{" "}
              <Link
                href={`/activity/quotes?status=accepted&client=${order.client_id}&quote=${billing.quote.id}`}
                className="font-mono text-struct underline-offset-2 hover:underline"
              >
                {billing.quote.code}
              </Link>
            </p>
          ) : null}
        </div>
        {editable ? (
          <WorkOrderLinesDialog orderId={order.id} orderCode={order.code} lines={billing.lines} services={services} />
        ) : null}
      </div>
      <QuoteLinesTable lines={billing.lines} label={`Servicios de la orden ${order.code}`} />
      {billing.lines.length > 0 ? <TotalsList amounts={billing.amounts} /> : null}
      {editable ? null : (
        <p className="text-xs text-muted-foreground">
          La orden está {order.status === "completed" ? "completada" : "cancelada"}: sus servicios ya no se pueden
          cambiar.
        </p>
      )}
    </section>
  );
}
