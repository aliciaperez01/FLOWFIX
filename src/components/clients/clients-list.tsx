"use client";

import type { ReactNode } from "react";
import { Mail, MapPin, Phone, User, type LucideIcon } from "lucide-react";

import {
  ActiveBadge,
  CompactList,
  CompactRow,
  DetailField,
  DetailList,
  RowDialog,
  RowTrigger,
  useRowDialog,
} from "@/components/flow/compact-list";
import type { ClientRow } from "@/lib/clients/queries";
import { ClientFormDialog } from "./client-form-dialog";
import { ClientStatusDialog } from "./client-status-dialog";

/*
 * Tarjetas de cliente (ARCHITECTURE §6.4, F-CLI-1): una por fila, con nombre,
 * CIF/NIF y estado arriba y los datos de contacto completos debajo. Toda la
 * tarjeta abre el detalle con Editar y Desactivar/Reactivar (patrón compact-list).
 * En estrecho el nombre salta de línea (en táctil no hay tooltip); desde 30rem se recorta.
 * Las columnas dependen del ancho de la lista (container query, en rem).
 */
export function ClientsList({ clients }: { clients: ClientRow[] }) {
  const dialog = useRowDialog(clients);
  const client = dialog.selected;

  return (
    <>
      <CompactList label="Clientes" empty={clients.length === 0 ? "No hay clientes que coincidan con la búsqueda." : null}>
        {clients.map((item) => (
          <CompactRow key={item.id} className="grid-cols-1 gap-3.5 rounded-md p-3 not-first:mt-1.5 @min-[12rem]:p-4 @min-[30rem]:px-5 @min-[30rem]:py-4.5">
            <div className="grid grid-cols-1 items-start gap-x-3 gap-y-2.5 @min-[22rem]:grid-cols-[minmax(0,1fr)_auto]">
              <div className="min-w-0">
                <h2 className="min-w-0">
                  <RowTrigger
                    text={item.name}
                    onOpen={(trigger) => dialog.open(item.id, trigger)}
                    className="text-[1.0625rem] leading-snug font-semibold after:rounded-md @max-[30rem]:[&_[data-slot=tooltip-trigger]]:[overflow-wrap:anywhere] @max-[30rem]:[&_[data-slot=tooltip-trigger]]:whitespace-normal"
                  />
                </h2>
                <p className="mt-0.5 text-[0.8125rem] leading-5 text-muted-foreground">
                  CIF/NIF{" "}
                  <span className="font-mono [overflow-wrap:anywhere] text-foreground">{item.tax_id || "—"}</span>
                </p>
              </div>
              <span className="order-first justify-self-start @min-[22rem]:order-none">
                <ActiveBadge active={item.is_active} />
              </span>
            </div>
            <dl className="grid grid-cols-1 gap-x-5 gap-y-3 border-t border-line pt-3.5 @min-[30rem]:grid-cols-2 @min-[52rem]:grid-cols-[minmax(0,0.98fr)_minmax(0,0.74fr)_minmax(0,2fr)_minmax(0,1.5fr)]">
              <ClientField icon={User} label="Contacto">
                {item.contact_name}
              </ClientField>
              <ClientField icon={Phone} label="Teléfono">
                {item.phone}
              </ClientField>
              <ClientField icon={Mail} label="Email">
                {item.email ? <EmailText email={item.email} /> : null}
              </ClientField>
              <ClientField icon={MapPin} label="Dirección">
                {item.address}
              </ClientField>
            </dl>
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

/*
 * Dato de la tarjeta, completo (salta de línea, no se recorta). Sin `relative`:
 * un elemento posicionado taparía el ::after del botón que cubre la tarjeta.
 */
function ClientField({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-2.5 text-xs leading-4.5 text-muted-foreground">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {label}
      </dt>
      <dd className="pl-6.5 text-sm leading-normal [overflow-wrap:anywhere] text-text-strong tabular-nums">
        {children || <span className="text-muted-foreground">—</span>}
      </dd>
    </div>
  );
}

/* Si el email no cabe, salta de línea antes por el dominio que a mitad de palabra. */
function EmailText({ email }: { email: string }) {
  const domain = email.lastIndexOf("@") + 1;
  return (
    <>
      {email.slice(0, domain)}
      <wbr />
      {email.slice(domain)}
    </>
  );
}
