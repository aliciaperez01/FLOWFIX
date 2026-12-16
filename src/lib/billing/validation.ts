import { z } from "@/lib/validation/zod";

import { eurosToCents, parseDecimal } from "./money";

/* z.guid y no z.uuid: los ids del seed no siguen la variante RFC 4122. */
export const billingIdSchema = z.guid();

export const QUOTE_STATUSES = ["draft", "sent", "accepted", "rejected"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  draft: "Borrador",
  sent: "Enviado",
  accepted: "Aceptado",
  rejected: "Rechazado",
};

/* ------------------------------------------------------------------ */
/* Servicios (F-SRV-1)                                                 */
/* ------------------------------------------------------------------ */

/* Entrada del formulario de servicio. Euros en la interfaz → céntimos en la BD. */
export const serviceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Escribe el nombre del servicio.")
    .max(200, "El nombre no puede superar los 200 caracteres."),
  description: z
    .string()
    .trim()
    .max(1000, "La descripción no puede superar los 1000 caracteres.")
    .transform((value) => (value === "" ? null : value)),
  price: z.string().transform((value, ctx) => {
    const cents = eurosToCents(value);
    if (cents === null) {
      ctx.addIssue({ code: "custom", message: "Escribe un precio en euros, con hasta 2 decimales (p. ej. 45,50)." });
      return z.NEVER;
    }
    return cents;
  }),
  vat_rate: z.string().transform((value, ctx) => {
    const rate = parseDecimal(value);
    if (rate === null || rate > 100) {
      ctx.addIssue({ code: "custom", message: "Escribe un IVA entre 0 y 100, con hasta 2 decimales." });
      return z.NEVER;
    }
    return rate;
  }),
});

export type ServiceInput = z.infer<typeof serviceSchema>;
export type ServiceField = keyof ServiceInput;
export const SERVICE_FIELDS = ["name", "description", "price", "vat_rate"] as const satisfies readonly ServiceField[];

export const SERVICE_STATUS_FILTERS = ["active", "inactive", "all"] as const;
export type ServiceStatusFilter = (typeof SERVICE_STATUS_FILTERS)[number];

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export function parseServiceFilters(params: Record<string, string | string[] | undefined>): {
  status: ServiceStatusFilter;
} {
  return { status: z.enum(SERVICE_STATUS_FILTERS).catch("active").parse(first(params.status) ?? "active") };
}

/* ------------------------------------------------------------------ */
/* Presupuestos (F-PRE-1..3)                                           */
/* ------------------------------------------------------------------ */

export const MAX_QUOTE_LINES = 50;

/* Líneas del editor: llegan como JSON en un campo oculto. Precio e IVA los copia la BD (RN-08). */
const quoteLineSchema = z.object({
  service_id: z.guid({ error: "Elige un servicio en cada línea." }),
  quantity: z
    .string()
    .transform((value, ctx) => {
      const quantity = parseDecimal(value);
      if (quantity === null || quantity <= 0) {
        ctx.addIssue({ code: "custom", message: "La cantidad debe ser mayor que 0, con hasta 2 decimales." });
        return z.NEVER;
      }
      return quantity;
    }),
});

/* Campo oculto con el JSON de las líneas → array validado. */
function linesJsonSchema<T extends z.ZodType>(line: T, max: string) {
  return z
    .string()
    .transform((value, ctx) => {
      try {
        return JSON.parse(value === "" ? "[]" : value) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "Las líneas no son válidas." });
        return z.NEVER;
      }
    })
    .pipe(z.array(line, { error: "Las líneas no son válidas." }).max(MAX_QUOTE_LINES, max));
}

export const quoteLinesSchema = linesJsonSchema(
  quoteLineSchema,
  `Un presupuesto admite como máximo ${MAX_QUOTE_LINES} líneas.`,
);

export const quoteSchema = z.object({
  client_id: z.guid({ error: "Elige un cliente." }),
  notes: z
    .string()
    .trim()
    .max(2000, "Las notas no pueden superar los 2000 caracteres.")
    .transform((value) => (value === "" ? null : value)),
  lines: quoteLinesSchema,
});

export type QuoteInput = z.infer<typeof quoteSchema>;
export type QuoteField = keyof QuoteInput;
export const QUOTE_FIELDS = ["client_id", "notes", "lines"] as const satisfies readonly QuoteField[];

/*
 * Líneas de servicio de una orden (F-OT-7): como las del presupuesto y, en las
 * ya guardadas, su `id` para que la BD conserve el precio congelado (RN-08).
 */
const workOrderLineSchema = quoteLineSchema.extend({ id: z.guid({ error: "Las líneas no son válidas." }).optional() });

export const workOrderLinesSchema = z.object({
  lines: linesJsonSchema(workOrderLineSchema, `Una orden admite como máximo ${MAX_QUOTE_LINES} líneas.`),
});
export type WorkOrderLinesField = keyof z.infer<typeof workOrderLinesSchema>;

export const QUOTE_STATUS_FILTERS = ["all", ...QUOTE_STATUSES] as const;

export const quoteFiltersSchema = z.object({
  status: z.enum(QUOTE_STATUS_FILTERS).catch("all"),
  client: z.union([z.literal("all"), z.guid()]).catch("all"),
});

export type QuoteFilters = z.infer<typeof quoteFiltersSchema>;

export function parseQuoteFilters(params: Record<string, string | string[] | undefined>): QuoteFilters {
  return quoteFiltersSchema.parse({
    status: first(params.status) ?? "all",
    client: first(params.client) ?? "all",
  });
}
