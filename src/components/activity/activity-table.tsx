import Link from "next/link";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ActivityAction, ActivityEntityType } from "@/lib/activity/filters";
import type { ActivityRow } from "@/lib/activity/queries";
import { ACTION_LABEL, ENTITY_TYPE_LABEL } from "@/lib/activity/summary";
import { formatScheduled } from "@/lib/work-orders/dates";
import { TruncatedText } from "@/components/flow/truncated-text";

const EMPTY = <span className="text-muted-foreground">—</span>;

/*
 * Tabla del registro (minimalismo, §6.4–6.5): fecha y hora en Europe/Madrid con
 * cifras tabulares; scroll horizontal propio en móvil. El elemento enlaza a su
 * detalle cuando existe (órdenes).
 */
export function ActivityTable({ rows }: { rows: ActivityRow[] }) {
  return (
    <div className="overflow-hidden rounded-md border border-line bg-panel transition-colors">
      <Table className="min-w-200" containerLabel="Registro de actividad (desplazable)">
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Fecha y hora</TableHead>
            <TableHead scope="col">Persona</TableHead>
            <TableHead scope="col">Acción</TableHead>
            <TableHead scope="col">Tipo</TableHead>
            <TableHead scope="col">Elemento</TableHead>
            <TableHead scope="col">Detalle</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                No hay actividad que coincida con los filtros.
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="whitespace-nowrap tabular-nums">
                  <time dateTime={row.created_at}>{formatScheduled(row.created_at)}</time>
                </TableCell>
                <TableCell className="font-medium text-text-strong">
                  <TruncatedText text={row.actor_name} className="max-w-48" />
                </TableCell>
                <TableCell>{ACTION_LABEL[row.action as ActivityAction] ?? row.action}</TableCell>
                <TableCell>{ENTITY_TYPE_LABEL[row.entity_type as ActivityEntityType] ?? row.entity_type}</TableCell>
                <TableCell>
                  {row.entity_href ? (
                    <Link
                      href={row.entity_href}
                      className="inline-block max-w-64 rounded-sm align-bottom text-text-strong underline-offset-2 hover:text-struct hover:underline"
                    >
                      <TruncatedText text={row.entity_label ?? "Ver orden"} />
                    </Link>
                  ) : (
                    row.entity_label ? <TruncatedText text={row.entity_label} className="max-w-64" /> : EMPTY
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">{row.summary ?? EMPTY}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
