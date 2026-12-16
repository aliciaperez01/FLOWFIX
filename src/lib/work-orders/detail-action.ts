"use server";

import { requireRole } from "@/lib/auth/session";
import { workOrderIdSchema } from "@/lib/validation/work-orders";
import type { WorkOrderHistoryEntry } from "@/types/work-order";
import {
  getWorkOrder,
  listWorkOrderHistory,
  listWorkOrderOptions,
  type WorkOrderDetail,
  type WorkOrderOption,
} from "./queries";

export type WorkOrderDetailResult =
  | {
      status: "ok";
      order: WorkOrderDetail;
      history: WorkOrderHistoryEntry[];
      technicians: WorkOrderOption[];
    }
  | { status: "not_found" | "error"; message: string };

/*
 * Detalle de una orden para el modal del panel (#41): se carga al abrirlo, con
 * las mismas consultas que `/work-orders/[id]`. Solo admin: guard aquí (las
 * Server Actions son accesibles por POST directo), en cada consulta y RLS.
 */
export async function loadWorkOrderDetailAction(id: string): Promise<WorkOrderDetailResult> {
  await requireRole("admin");
  /* Id no válido (H-09): misma respuesta que una orden inexistente, sin consultar. */
  const parsed = workOrderIdSchema.safeParse(id);
  if (!parsed.success) return { status: "not_found", message: "La orden no existe." };
  try {
    const order = await getWorkOrder(parsed.data);
    if (!order) return { status: "not_found", message: "La orden no existe." };
    const [history, options] = await Promise.all([
      listWorkOrderHistory(order.id),
      listWorkOrderOptions(),
    ]);
    return { status: "ok", order, history, technicians: options.technicians };
  } catch {
    /* Las consultas ya registran el error (logServerError). */
    return { status: "error", message: "No se pudo cargar la orden. Inténtalo de nuevo." };
  }
}
