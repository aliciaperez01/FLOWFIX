import { CircleCheck, Lock } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { UserRow } from "@/lib/users/queries";
import { UserStatusDialog } from "./user-status-dialog";
import { TruncatedText } from "@/components/flow/truncated-text";

const ROLE_LABEL: Record<UserRow["role"], string> = {
  admin: "Administrador",
  technician: "Técnico",
};

/*
 * Tabla de usuarios (minimalismo, §6.5). Estado con icono + texto, no solo color.
 * El admin actual no ve la acción sobre sí mismo (no puede bloquearse; la
 * Server Action y la BD también lo impiden).
 */
export function UsersTable({ users, currentUserId }: { users: UserRow[]; currentUserId: string }) {
  return (
    <div className="overflow-hidden rounded-md border border-line bg-panel transition-colors">
      <Table className="min-w-160" containerLabel="Usuarios (desplazable)">
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Nombre</TableHead>
            <TableHead scope="col">Email</TableHead>
            <TableHead scope="col">Rol</TableHead>
            <TableHead scope="col">Estado</TableHead>
            <TableHead scope="col">
              <span className="sr-only">Acciones</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                No hay usuarios que coincidan con la búsqueda.
              </TableCell>
            </TableRow>
          ) : (
            users.map((user) => (
              <TableRow key={user.id}>
                <TableCell className="font-medium text-text-strong">
                  <span className="flex min-w-0 items-baseline gap-1">
                    <TruncatedText text={user.full_name} className="max-w-56" />
                    {user.id === currentUserId ? (
                      <span className="shrink-0 whitespace-nowrap text-muted-foreground"> (tú)</span>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell>{user.email}</TableCell>
                <TableCell>{ROLE_LABEL[user.role]}</TableCell>
                <TableCell>
                  {user.is_active ? (
                    <Badge className="bg-ok-fg/18 text-ok-fg">
                      <CircleCheck aria-hidden="true" />
                      Activo
                    </Badge>
                  ) : (
                    <Badge variant="outline">
                      <Lock aria-hidden="true" />
                      Bloqueado
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-2">
                    {user.id === currentUserId ? null : <UserStatusDialog user={user} />}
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
