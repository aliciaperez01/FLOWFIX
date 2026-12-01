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
