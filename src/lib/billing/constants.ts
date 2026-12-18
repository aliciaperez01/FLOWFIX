/*
 * Constantes de facturación sin Zod: las usan componentes cliente.
 * Los esquemas de `./validation` las importan de aquí y se quedan en servidor.
 */

export const QUOTE_STATUSES = ["draft", "sent", "accepted", "rejected"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  draft: "Borrador",
  sent: "Enviado",
  accepted: "Aceptado",
  rejected: "Rechazado",
};

export const SERVICE_STATUS_FILTERS = ["active", "inactive", "all"] as const;
export type ServiceStatusFilter = (typeof SERVICE_STATUS_FILTERS)[number];

export const MAX_QUOTE_LINES = 50;
