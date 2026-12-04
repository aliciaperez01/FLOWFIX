import { CircleCheck, CircleSlash } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ClientRow } from "@/lib/clients/queries";
import { ClientFormDialog } from "./client-form-dialog";
import { ClientStatusDialog } from "./client-status-dialog";
import { TruncatedText } from "@/components/flow/truncated-text";

const EMPTY = <span className="text-muted-foreground">—</span>;

/* Tabla de clientes (minimalismo, §6.5). Estado con icono + texto, no solo color. */
export function ClientsTable({ clients }: { clients: ClientRow[] }) {
  return (
    <div className="overflow-hidden rounded-md border border-line bg-panel transition-colors">
      <Table className="min-w-200" containerLabel="Clientes (desplazable)">
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Nombre</TableHead>
            <TableHead scope="col">CIF/NIF</TableHead>
            <TableHead scope="col">Contacto</TableHead>
            <TableHead scope="col">Email</TableHead>
            <TableHead scope="col">Teléfono</TableHead>
            <TableHead scope="col">Estado</TableHead>
            <TableHead scope="col">
              <span className="sr-only">Acciones</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {clients.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                No hay clientes que coincidan con la búsqueda.
              </TableCell>
            </TableRow>
          ) : (
            clients.map((client) => (
              <TableRow key={client.id}>
                <TableCell className="font-medium text-text-strong">
                  <TruncatedText text={client.name} className="max-w-56" />
                </TableCell>
                <TableCell className="font-mono text-xs">{client.tax_id ?? EMPTY}</TableCell>
                <TableCell>{client.contact_name ?? EMPTY}</TableCell>
                <TableCell>{client.email ?? EMPTY}</TableCell>
                <TableCell className="tabular-nums">{client.phone ?? EMPTY}</TableCell>
                <TableCell>
                  {client.is_active ? (
                    <Badge className="bg-ok-fg/18 text-ok-fg">
                      <CircleCheck aria-hidden="true" />
                      Activo
                    </Badge>
                  ) : (
                    <Badge variant="outline">
                      <CircleSlash aria-hidden="true" />
                      Inactivo
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-2">
                    <ClientFormDialog client={client} />
                    <ClientStatusDialog client={client} />
                  </div>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
