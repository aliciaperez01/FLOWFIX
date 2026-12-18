"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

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
import type { ActivityAction, ActivityEntityType } from "@/lib/activity/filters";
import type { ActivityRow } from "@/lib/activity/queries";
import { ACTION_LABEL, ENTITY_TYPE_LABEL } from "@/lib/activity/summary";
import { formatDateTime } from "@/lib/work-orders/dates";

const actionLabel = (row: ActivityRow) => ACTION_LABEL[row.action as ActivityAction] ?? row.action;
const typeLabel = (row: ActivityRow) => ENTITY_TYPE_LABEL[row.entity_type as ActivityEntityType] ?? row.entity_type;
const elementLabel = (row: ActivityRow) => row.entity_label ?? typeLabel(row);

/*
 * Registro de actividad en lista compacta (#48). Fecha y hora en Europe/Madrid
 * con cifras tabulares. La fila abre el detalle (persona, acción, tipo, resumen
 * de cambios) y, si es una orden, el enlace a su página.
 *
 * < 30rem: elemento y debajo persona · acción, con la hora a la derecha.
 * ≥ 30rem: fecha | elemento y resumen | persona | acción · tipo.
 */
export function ActivityList({ rows }: { rows: ActivityRow[] }) {
  const dialog = useRowDialog(rows);
  const row = dialog.selected;

  return (
    <>
      <CompactList
        label="Registro de actividad"
        empty={rows.length === 0 ? "No hay actividad que coincida con los filtros." : null}
      >
        {rows.map((item) => (
          <CompactRow
            key={item.id}
            className="grid-cols-1 @min-[16rem]:grid-cols-[minmax(0,1fr)_auto] @min-[30rem]:grid-cols-[8.5rem_minmax(0,1fr)_minmax(0,10rem)_minmax(0,11rem)]"
          >
            <span className="row-start-2 self-start @min-[16rem]:col-start-2 @min-[16rem]:row-start-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums @min-[30rem]:col-start-1 @min-[30rem]:self-center @min-[30rem]:text-sm @min-[30rem]:text-text">
              <time dateTime={item.created_at}>{formatDateTime(item.created_at)}</time>
            </span>
            <div className="col-start-1 row-start-1 min-w-0 @min-[30rem]:col-start-2">
              <RowTrigger text={elementLabel(item)} onOpen={(trigger) => dialog.open(item.id, trigger)} />
              <RowMeta className="@min-[30rem]:hidden">{`${item.actor_name} · ${actionLabel(item)} · ${typeLabel(item)}`}</RowMeta>
              <RowMeta className="hidden @min-[30rem]:block">{item.summary ?? typeLabel(item)}</RowMeta>
            </div>
            <span className="hidden truncate text-sm text-text-strong @min-[30rem]:col-start-3 @min-[30rem]:row-start-1 @min-[30rem]:block">
              {item.actor_name}
            </span>
            <span className="hidden truncate text-sm @min-[30rem]:col-start-4 @min-[30rem]:row-start-1 @min-[30rem]:block">
              {`${actionLabel(item)} · ${typeLabel(item)}`}
            </span>
          </CompactRow>
        ))}
      </CompactList>

      <RowDialog
        open={row !== null}
        onClose={dialog.close}
        returnFocusRef={dialog.returnFocusRef}
        title={row ? elementLabel(row) : "Actividad"}
        eyebrow={
          row ? <p className="text-xs font-medium text-muted-foreground">{`${actionLabel(row)} · ${typeLabel(row)}`}</p> : null
        }
        description={row ? `Detalle del registro: ${actionLabel(row)} de ${row.actor_name}.` : "Detalle del registro."}
      >
        {row ? (
          <>
            <DetailList>
              <DetailField label="Fecha y hora">
                <time dateTime={row.created_at}>{formatDateTime(row.created_at)}</time>
              </DetailField>
              <DetailField label="Persona">{row.actor_name}</DetailField>
              <DetailField label="Acción">{actionLabel(row)}</DetailField>
              <DetailField label="Tipo">{typeLabel(row)}</DetailField>
              <DetailField label="Detalle" wide>
                {row.summary}
              </DetailField>
            </DetailList>
            {row.entity_href ? (
              <Link
                href={row.entity_href}
                className="inline-flex min-h-9 items-center gap-1.5 self-start justify-self-start rounded-sm text-sm text-struct underline-offset-2 hover:underline"
              >
                Abrir la página de la orden
                <ArrowUpRight aria-hidden="true" className="size-4" />
              </Link>
            ) : null}
          </>
        ) : null}
      </RowDialog>
    </>
  );
}
