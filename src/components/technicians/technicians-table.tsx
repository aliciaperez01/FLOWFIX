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
import type { TechnicianRow } from "@/lib/technicians/queries";
import { TechnicianFormDialog } from "./technician-form-dialog";
import { TechnicianStatusDialog } from "./technician-status-dialog";
import { TruncatedText } from "@/components/flow/truncated-text";

const EMPTY = <span className="text-muted-foreground">—</span>;

/* Tabla de técnicos (minimalismo, §6.5). Estado con icono + texto, no solo color. */
export function TechniciansTable({ technicians }: { technicians: TechnicianRow[] }) {
  return (
    <div className="overflow-hidden rounded-md border border-line bg-panel transition-colors">
      <Table className="min-w-160" containerLabel="Técnicos (desplazable)">
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Nombre</TableHead>
            <TableHead scope="col">Especialidad</TableHead>
            <TableHead scope="col">Teléfono</TableHead>
            <TableHead scope="col">Estado</TableHead>
            <TableHead scope="col">
              <span className="sr-only">Acciones</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {technicians.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                No hay técnicos que coincidan con la búsqueda.
              </TableCell>
            </TableRow>
          ) : (
            technicians.map((technician) => (
              <TableRow key={technician.id}>
                <TableCell className="font-medium text-text-strong">
                  <TruncatedText text={technician.full_name} className="max-w-56" />
                </TableCell>
                <TableCell>{technician.specialty ?? EMPTY}</TableCell>
                <TableCell className="tabular-nums">{technician.phone ?? EMPTY}</TableCell>
                <TableCell>
                  {technician.is_active ? (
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
                    <TechnicianFormDialog technician={technician} />
                    <TechnicianStatusDialog technician={technician} />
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
