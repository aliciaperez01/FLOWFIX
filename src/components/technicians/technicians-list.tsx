"use client";

import Link from "next/link";
import { CalendarClock } from "lucide-react";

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
import { Button } from "@/components/ui/button";
import type { TechnicianRow } from "@/lib/technicians/queries";
import { TechnicianFormDialog } from "./technician-form-dialog";
import { TechnicianStatusDialog } from "./technician-status-dialog";

/*
 * Lista compacta de técnicos (#48): nombre y especialidad, teléfono (desde md)
 * y estado. La fila abre el detalle con Editar, Desactivar/Reactivar y el
 * enlace a su ficha de turnos (#63).
 */
export function TechniciansList({ technicians }: { technicians: TechnicianRow[] }) {
  const dialog = useRowDialog(technicians);
  const technician = dialog.selected;

  return (
    <>
      <CompactList
        label="Técnicos"
        empty={technicians.length === 0 ? "No hay técnicos que coincidan con la búsqueda." : null}
      >
        {technicians.map((item) => (
          <CompactRow
            key={item.id}
            className="grid-cols-1 @min-[13rem]:grid-cols-[minmax(0,1fr)_auto] @min-[30rem]:grid-cols-[minmax(0,2fr)_minmax(0,9rem)_6rem]"
          >
            <div className="min-w-0">
              <RowTrigger text={item.full_name} onOpen={(trigger) => dialog.open(item.id, trigger)} />
              <RowMeta>{item.specialty ?? "Sin especialidad"}</RowMeta>
            </div>
            <span className="hidden truncate text-sm tabular-nums @min-[30rem]:block">{item.phone ?? "—"}</span>
            <span className="justify-self-start @min-[13rem]:justify-self-end">
              <ActiveBadge active={item.is_active} />
            </span>
          </CompactRow>
        ))}
      </CompactList>

      <RowDialog
        open={technician !== null}
        onClose={dialog.close}
        returnFocusRef={dialog.returnFocusRef}
        title={technician?.full_name ?? "Técnico"}
        eyebrow={<p className="text-xs font-medium text-muted-foreground">Técnico</p>}
        description={technician ? `Detalle del técnico ${technician.full_name}.` : "Detalle del técnico."}
        badges={technician ? <ActiveBadge active={technician.is_active} /> : null}
      >
        {technician ? (
          <>
            <div className="flex flex-wrap gap-2">
              <TechnicianFormDialog technician={technician} />
              <TechnicianStatusDialog technician={technician} />
              <Button asChild variant="outline" size="sm">
                <Link href={`/technicians/${technician.id}`}>
                  <CalendarClock aria-hidden="true" />
                  Turnos
                  <span className="sr-only"> de {technician.full_name}</span>
                </Link>
              </Button>
            </div>
            <DetailList>
              <DetailField label="Especialidad">{technician.specialty}</DetailField>
              <DetailField label="Teléfono">{technician.phone}</DetailField>
            </DetailList>
          </>
        ) : null}
      </RowDialog>
    </>
  );
}
