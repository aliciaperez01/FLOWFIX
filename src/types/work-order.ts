/*
 * Enums de órdenes de trabajo (docs/DATABASE.md §2).
 * Deben coincidir con `work_order_priority` y `work_order_status` de la BD.
 * Cuando existan los tipos generados de Supabase, se derivarán de ellos.
 */

export const WORK_ORDER_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type WorkOrderPriority = (typeof WORK_ORDER_PRIORITIES)[number];

export const WORK_ORDER_STATUSES = [
  "pending",
  "assigned",
  "in_progress",
  "completed",
  "cancelled",
] as const;
export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number];

/*
 * Línea del historial de una orden (F-OT-6, `work_order_history`), ya
 * resuelta en servidor para quien la ve: el admin ve el nombre real del
 * autor; el técnico, «Tú» o «Administración». Ambos ven el nombre de los
 * técnicos (el técnico vía RPC `list_my_work_order_history`).
 */
export type WorkOrderHistoryEntry = {
  id: string;
  created_at: string;
  from_status: WorkOrderStatus | null;
  to_status: WorkOrderStatus;
  /* true en la creación con técnico y en cada asignación, reasignación o desasignación. */
  technician_changed: boolean;
  from_technician: string | null;
  to_technician: string | null;
  author: string;
  note: string | null;
};
