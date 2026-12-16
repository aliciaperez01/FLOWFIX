import { z } from "@/lib/validation/zod";

/* Texto opcional: recorta espacios y guarda null si queda vacío. */
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => (value === "" ? null : value));

/* Entrada del formulario de cliente (F-CLI-1). Los mensajes explican cómo corregir. */
export const clientSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Escribe el nombre del cliente.")
    .max(200, "El nombre no puede superar los 200 caracteres."),
  tax_id: z
    .string()
    .trim()
    .toUpperCase()
    .max(20, "El CIF/NIF no puede superar los 20 caracteres.")
    .regex(/^[A-Z0-9-]*$/, "El CIF/NIF solo admite letras y números, sin espacios.")
    .transform((value) => (value === "" ? null : value)),
  contact_name: optionalText(200, "El contacto no puede superar los 200 caracteres."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "El email es demasiado largo.")
    .refine((value) => value === "" || z.email().safeParse(value).success, {
      message: "Escribe un email válido, por ejemplo nombre@empresa.com.",
    })
    .transform((value) => (value === "" ? null : value)),
  phone: optionalText(30, "El teléfono no puede superar los 30 caracteres."),
  address: optionalText(300, "La dirección no puede superar los 300 caracteres."),
});

export type ClientInput = z.infer<typeof clientSchema>;
export type ClientField = keyof ClientInput;
export const CLIENT_FIELDS = [
  "name",
  "tax_id",
  "contact_name",
  "email",
  "phone",
  "address",
] as const satisfies readonly ClientField[];

/* z.guid y no z.uuid: los ids del seed no siguen la variante RFC 4122 y z.uuid los rechazaría. */
export const clientIdSchema = z.guid();

/* Filtros de la lista (?q=&status=): cualquier valor desconocido vuelve al valor por defecto. */
export const CLIENT_STATUS_FILTERS = ["active", "inactive", "all"] as const;
export type ClientStatusFilter = (typeof CLIENT_STATUS_FILTERS)[number];

export const clientFiltersSchema = z.object({
  q: z.string().trim().max(100).catch(""),
  status: z.enum(CLIENT_STATUS_FILTERS).catch("active"),
});

export type ClientFilters = z.infer<typeof clientFiltersSchema>;

/* searchParams puede traer arrays: se toma el primer valor. */
export function parseClientFilters(
  params: Record<string, string | string[] | undefined>,
): ClientFilters {
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  return clientFiltersSchema.parse({
    q: first(params.q) ?? "",
    status: first(params.status) ?? "active",
  });
}

/*
 * Prepara el término para un filtro `ilike` entre comillas dentro de `or()` de
 * PostgREST: quita los caracteres que rompen la sintaxis (`"` `\` `,` `(` `)`).
 * Los comodines (`%`, `_`, `*`) no se escapan: solo amplían la búsqueda y la
 * RLS sigue limitando las filas visibles.
 */
export function toIlikeTerm(query: string): string {
  return query.replace(/["\\,()]/g, " ").trim();
}
