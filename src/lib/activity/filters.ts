import { z } from "@/lib/validation/zod";

/* Registro de actividad (F-ACT-1): valores de `activity_logs` (DATABASE). */
/* Desde #49: también servicios y presupuestos, con las acciones send, accept y reject. */
export const ACTIVITY_ENTITY_TYPES = ["client", "technician", "work_order", "profile", "service", "quote"] as const;
export type ActivityEntityType = (typeof ACTIVITY_ENTITY_TYPES)[number];

export const ACTIVITY_ACTIONS = [
  "create",
  "update",
  "deactivate",
  "activate",
  "assign",
  "status_change",
  "cancel",
  "send",
  "accept",
  "reject",
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

export const ACTIVITY_PAGE_SIZE = 10;

const optionalDate = z.union([z.literal(""), z.iso.date()]).catch("");

/*
 * Filtros de /activity (?type=&actor=&from=&to=&page=). Cualquier valor no
 * válido vuelve al valor por defecto. Las fechas son días en Europe/Madrid.
 */
export const activityFiltersSchema = z.object({
  type: z.enum(["all", ...ACTIVITY_ENTITY_TYPES]).catch("all"),
  /* z.guid: los ids del seed no siguen la variante RFC 4122. */
  actor: z.union([z.literal("all"), z.guid()]).catch("all"),
  from: optionalDate,
  to: optionalDate,
  page: z.coerce.number().int().min(1).max(100000).catch(1),
});

export type ActivityFilters = z.infer<typeof activityFiltersSchema>;

/* searchParams puede traer arrays: se toma el primer valor. */
export function parseActivityFilters(
  params: Record<string, string | string[] | undefined>,
): ActivityFilters {
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  return activityFiltersSchema.parse({
    type: first(params.type) ?? "all",
    actor: first(params.actor) ?? "all",
    from: first(params.from) ?? "",
    to: first(params.to) ?? "",
    page: first(params.page) ?? 1,
  });
}

/* URL de /activity con los filtros activos (los valores por defecto no se escriben). */
export function activityHref(filters: ActivityFilters, page = filters.page): string {
  const params = new URLSearchParams();
  if (filters.type !== "all") params.set("type", filters.type);
  if (filters.actor !== "all") params.set("actor", filters.actor);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/activity?${query}` : "/activity";
}
