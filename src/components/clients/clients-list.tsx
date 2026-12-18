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
import type { ClientRow } from "@/lib/clients/queries";
import { ClientFormDialog } from "./client-form-dialog";
import { ClientStatusDialog } from "./client-status-dialog";

/*
 * Lista compacta de clientes (#48): nombre y contacto, CIF/NIF y teléfono (desde
 * md) y estado. La fila abre el detalle completo con Editar y Desactivar/Reactivar.
 */
export function ClientsList({ clients }: { clients: ClientRow[] }) {
  const dialog = useRowDialog(clients);
  const client = dialog.selected;

  return (
    <>
      <CompactList label="Clientes" empty={clients.length === 0 ? "No hay clientes que coincidan con la búsqueda." : null}>
        {clients.map((item) => (
          <CompactRow
            key={item.id}
            className="grid-cols-1 @min-[13rem]:grid-cols-[minmax(0,1fr)_auto] @min-[30rem]:grid-cols-[minmax(0,2fr)_minmax(0,7rem)_minmax(0,8rem)_6rem]"
          >
            <div className="min-w-0">
              <RowTrigger text={item.name} onOpen={(trigger) => dialog.open(item.id, trigger)} />
              <RowMeta>{[item.contact_name, item.email].filter(Boolean).join(" · ") || "Sin contacto"}</RowMeta>
            </div>
            <span className="hidden truncate font-mono text-xs text-muted-foreground @min-[30rem]:block">{item.tax_id ?? "—"}</span>
            <span className="hidden truncate text-sm tabular-nums @min-[30rem]:block">{item.phone ?? "—"}</span>
            <span className="justify-self-start @min-[13rem]:justify-self-end">
              <ActiveBadge active={item.is_active} />
            </span>
          </CompactRow>
        ))}
      </CompactList>

      <RowDialog
        open={client !== null}
        onClose={dialog.close}
        returnFocusRef={dialog.returnFocusRef}
        title={client?.name ?? "Cliente"}
        eyebrow={<p className="text-xs font-medium text-muted-foreground">Cliente</p>}
        description={client ? `Detalle del cliente ${client.name}.` : "Detalle del cliente."}
        badges={client ? <ActiveBadge active={client.is_active} /> : null}
      >
        {client ? (
          <>
            <div className="flex flex-wrap gap-2">
              <ClientFormDialog client={client} />
              <ClientStatusDialog client={client} />
            </div>
            <DetailList>
              <DetailField label="CIF/NIF">{client.tax_id ? <span className="font-mono">{client.tax_id}</span> : null}</DetailField>
              <DetailField label="Contacto">{client.contact_name}</DetailField>
              <DetailField label="Email">{client.email}</DetailField>
              <DetailField label="Teléfono">{client.phone}</DetailField>
              <DetailField label="Dirección" wide>
                {client.address}
              </DetailField>
            </DetailList>
          </>
        ) : null}
      </RowDialog>
    </>
  );
}
