"use client";

import {
  ActiveBadge,
  CompactList,
  CompactRow,
  DetailField,
  DetailList,
  RowDialog,
  RowMeta,
  RowTrigger,
  useRowDialog,
} from "@/components/flow/compact-list";
import { formatMoney, formatVat } from "@/lib/billing/money";
import type { ServiceRow } from "@/lib/billing/queries";
import { ServiceFormDialog } from "./service-form-dialog";
import { ServiceStatusDialog } from "./service-status-dialog";

/*
 * Catálogo de servicios (F-SRV-1) como lista compacta (#48): nombre y
 * descripción, precio sin IVA e IVA (desde md) y estado. La fila abre el
 * detalle con Editar y Desactivar/Reactivar.
 */
export function ServicesList({ services }: { services: ServiceRow[] }) {
  const dialog = useRowDialog(services);
  const service = dialog.selected;

  return (
    <>
      <CompactList label="Servicios" empty={services.length === 0 ? "No hay servicios con este filtro." : null}>
        {services.map((item) => (
          <CompactRow
            key={item.id}
            className="grid-cols-1 @min-[13rem]:grid-cols-[minmax(0,1fr)_auto] @min-[30rem]:grid-cols-[minmax(0,2fr)_7rem_minmax(0,4.5rem)_6rem]"
          >
            <div className="min-w-0">
              <RowTrigger text={item.name} onOpen={(trigger) => dialog.open(item.id, trigger)} />
              <RowMeta>
                <span className="tabular-nums @min-[30rem]:hidden">{formatMoney(item.unit_price_cents)} · </span>
                {item.description ?? "Sin descripción"}
              </RowMeta>
            </div>
            <span className="hidden text-right text-sm tabular-nums @min-[30rem]:block">
              <span className="sr-only">Precio sin IVA: </span>
              {formatMoney(item.unit_price_cents)}
            </span>
            <span className="hidden text-right text-sm text-muted-foreground tabular-nums @min-[30rem]:block">
              <span className="sr-only">IVA: </span>
              {formatVat(item.vat_rate)}
            </span>
            <span className="justify-self-start @min-[13rem]:justify-self-end">
              <ActiveBadge active={item.is_active} />
            </span>
          </CompactRow>
        ))}
      </CompactList>

      <RowDialog
        open={service !== null}
        onClose={dialog.close}
        returnFocusRef={dialog.returnFocusRef}
        title={service?.name ?? "Servicio"}
        eyebrow={<p className="text-xs font-medium text-muted-foreground">Servicio</p>}
        description={service ? `Detalle del servicio ${service.name}.` : "Detalle del servicio."}
        badges={service ? <ActiveBadge active={service.is_active} /> : null}
      >
        {service ? (
          <>
            <div className="flex flex-wrap gap-2">
              <ServiceFormDialog service={service} />
              <ServiceStatusDialog service={service} />
            </div>
            <DetailList>
              <DetailField label="Precio sin IVA">{formatMoney(service.unit_price_cents)}</DetailField>
              <DetailField label="IVA">{formatVat(service.vat_rate)}</DetailField>
              <DetailField label="Descripción" wide>
                {service.description}
              </DetailField>
            </DetailList>
          </>
        ) : null}
      </RowDialog>
    </>
  );
}
