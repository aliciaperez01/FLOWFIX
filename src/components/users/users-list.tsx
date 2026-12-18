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
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/work-orders/dates";
import type { UserRow } from "@/lib/users/queries";
import { UserStatusDialog } from "./user-status-dialog";

/* Etiqueta del admin principal (RN-12), con el estilo neutro de Badge. */
function OwnerBadge() {
  return (
    <Badge variant="outline" className="shrink-0">
      Principal
    </Badge>
  );
}

const ROLE_LABEL: Record<UserRow["role"], string> = {
  admin: "Administrador",
  technician: "Técnico",
};

/*
 * Lista compacta de usuarios (#48): nombre y email, rol (desde md) y estado.
 * La fila abre el detalle con Bloquear/Desbloquear. El admin actual no ve la
 * acción sobre sí mismo (la Server Action y la BD también lo impiden). El admin
 * principal (RN-12) lleva la etiqueta «Principal» y nadie ve su bloqueo.
 */
export function UsersList({ users, currentUserId }: { users: UserRow[]; currentUserId: string }) {
  const dialog = useRowDialog(users);
  const user = dialog.selected;
  const isSelf = user?.id === currentUserId;
  const canChangeAccess = user !== null && !isSelf && !user.is_owner;

  return (
    <>
      <CompactList label="Usuarios" empty={users.length === 0 ? "No hay usuarios que coincidan con la búsqueda." : null}>
        {users.map((item) => (
          <CompactRow
            key={item.id}
            className="grid-cols-1 @min-[13rem]:grid-cols-[minmax(0,1fr)_auto] @min-[30rem]:grid-cols-[minmax(0,2fr)_8rem_6.5rem]"
          >
            <div className="min-w-0">
              <div className="flex min-w-0 items-baseline gap-1">
                <RowTrigger text={item.full_name} onOpen={(trigger) => dialog.open(item.id, trigger)} />
                {item.id === currentUserId ? (
                  <span className="shrink-0 text-sm whitespace-nowrap text-muted-foreground">(tú)</span>
                ) : null}
                {item.is_owner ? <OwnerBadge /> : null}
              </div>
              <RowMeta>{item.email}</RowMeta>
            </div>
            <span className="hidden truncate text-sm @min-[30rem]:block">{ROLE_LABEL[item.role]}</span>
            <span className="justify-self-start @min-[13rem]:justify-self-end">
              <ActiveBadge active={item.is_active} inactiveLabel="Bloqueado" />
            </span>
          </CompactRow>
        ))}
      </CompactList>

      <RowDialog
        open={user !== null}
        onClose={dialog.close}
        returnFocusRef={dialog.returnFocusRef}
        title={user ? `${user.full_name}${isSelf ? " (tú)" : ""}` : "Usuario"}
        eyebrow={<p className="text-xs font-medium text-muted-foreground">Usuario</p>}
        description={user ? `Detalle del usuario ${user.full_name}.` : "Detalle del usuario."}
        badges={
          user ? (
            <>
              <ActiveBadge active={user.is_active} inactiveLabel="Bloqueado" />
              {user.is_owner ? <OwnerBadge /> : null}
            </>
          ) : null
        }
      >
        {user ? (
          <>
            {canChangeAccess ? (
              <div className="flex flex-wrap gap-2">
                <UserStatusDialog user={user} />
              </div>
            ) : null}
            <DetailList>
              <DetailField label="Email" wide>
                {user.email}
              </DetailField>
              <DetailField label="Rol">{ROLE_LABEL[user.role]}</DetailField>
              <DetailField label="Alta">{formatDate(user.created_at)}</DetailField>
            </DetailList>
          </>
        ) : null}
      </RowDialog>
    </>
  );
}
