"use client";

import { useActionState } from "react";
import { CheckCheck } from "lucide-react";

import { CompactList, CompactRow, RowActions } from "@/components/flow/compact-list";
import { StatusMessage } from "@/components/flow/action-announcer";
import { Button } from "@/components/ui/button";
import {
  markNotificationsReadAction,
  openNotificationAction,
  type NotificationActionState,
} from "@/lib/notifications/actions";
import type { NotificationRow } from "@/lib/notifications/queries";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/work-orders/dates";

const IDLE: NotificationActionState = { status: "idle", message: null };

/*
 * Lista de avisos del técnico (F-NOT-1) con las filas compactas de #48.
 * Toda la fila abre el aviso (form → marca leído y lleva a la orden). Si la
 * orden ya no es suya (reasignada), no hay enlace: solo «Marcar como leído».
 * No leído: punto + texto en negrita + «Sin leer» para lectores (no solo color).
 */
export function NotificationsList({
  notifications,
  unread,
}: {
  notifications: NotificationRow[];
  unread: number;
}) {
  const [state, markAll, pending] = useActionState(markNotificationsReadAction, IDLE);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <StatusMessage message={state.message} />
        <form action={markAll} className="ml-auto">
          <Button type="submit" variant="outline" size="sm" disabled={pending || unread === 0}>
            <CheckCheck aria-hidden="true" />
            Marcar todo como leído
          </Button>
        </form>
      </div>
      <CompactList
        label="Avisos"
        empty={notifications.length === 0 ? "No tienes avisos. Te avisaremos aquí cuando se te asigne una orden." : null}
      >
        {notifications.map((notification) => (
          <NotificationItem key={notification.id} notification={notification} />
        ))}
      </CompactList>
    </div>
  );
}

function NotificationItem({ notification }: { notification: NotificationRow }) {
  const isUnread = notification.read_at === null;
  const when = formatDateTime(notification.created_at);
  const content = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden="true"
          className={cn("size-2 shrink-0 rounded-full", isUnread ? "bg-struct" : "bg-transparent")}
        />
        <span className={cn("min-w-0 truncate text-sm", isUnread ? "font-semibold text-text-strong" : "text-text")}>
          {notification.order ? (
            <>
              Orden asignada: <span className="font-mono text-xs">{notification.order.code}</span> ·{" "}
              {notification.order.title}
            </>
          ) : (
            "Orden asignada que ya no está a tu cargo"
          )}
        </span>
        {isUnread ? <span className="sr-only">(sin leer)</span> : null}
      </span>
      <span className="pl-4 text-xs text-muted-foreground tabular-nums">{when}</span>
    </>
  );

  return (
    <CompactRow className="grid-cols-[minmax(0,1fr)_auto]" data-unread={isUnread ? "true" : undefined}>
      {notification.order ? (
        <form action={openNotificationAction} className="col-span-2 min-w-0">
          <input type="hidden" name="id" value={notification.id} />
          <button
            type="submit"
            className="flex w-full min-w-0 flex-col gap-0.5 rounded-sm py-0.5 text-left group-hover:text-struct after:absolute after:inset-0 after:rounded-sm after:content-[''] focus-visible:outline-accent"
          >
            {content}
          </button>
        </form>
      ) : (
        <>
          <div className="flex min-w-0 flex-col gap-0.5 py-0.5">{content}</div>
          {isUnread ? <MarkOneRead id={notification.id} /> : null}
        </>
      )}
    </CompactRow>
  );
}

function MarkOneRead({ id }: { id: string }) {
  const [, action, pending] = useActionState(markNotificationsReadAction, IDLE);
  return (
    <RowActions>
      <form action={action}>
        <input type="hidden" name="id" value={id} />
        <Button type="submit" variant="ghost" size="sm" disabled={pending}>
          Marcar como leído
        </Button>
      </form>
    </RowActions>
  );
}
