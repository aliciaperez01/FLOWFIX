import { z } from "@/lib/validation/zod";

/* Texto opcional: recorta espacios y guarda null si queda vacío. */
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => (value === "" ? null : value));

/*
 * Entrada del formulario de edición de técnico (F-TEC-1). `full_name` va a
 * `profiles`; `phone` y `specialty`, a `technicians`. Sin alta: los técnicos
 * nuevos requieren crear el usuario (Issue aparte).
 */
export const technicianSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(1, "Escribe el nombre del técnico.")
    .max(200, "El nombre no puede superar los 200 caracteres."),
  phone: optionalText(30, "El teléfono no puede superar los 30 caracteres."),
  specialty: optionalText(100, "La especialidad no puede superar los 100 caracteres."),
});

export type TechnicianInput = z.infer<typeof technicianSchema>;
export type TechnicianField = keyof TechnicianInput;
export const TECHNICIAN_FIELDS = [
  "full_name",
  "phone",
  "specialty",
] as const satisfies readonly TechnicianField[];

/* z.guid y no z.uuid: los ids del seed no siguen la variante RFC 4122. */
export const technicianIdSchema = z.guid();

/* Filtros de la lista (?q=&status=): cualquier valor desconocido vuelve al valor por defecto. */
export const TECHNICIAN_STATUS_FILTERS = ["active", "inactive", "all"] as const;
export type TechnicianStatusFilter = (typeof TECHNICIAN_STATUS_FILTERS)[number];

export const technicianFiltersSchema = z.object({
  q: z.string().trim().max(100).catch(""),
  status: z.enum(TECHNICIAN_STATUS_FILTERS).catch("active"),
});

export type TechnicianFilters = z.infer<typeof technicianFiltersSchema>;

/* searchParams puede traer arrays: se toma el primer valor. */
export function parseTechnicianFilters(
  params: Record<string, string | string[] | undefined>,
): TechnicianFilters {
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  return technicianFiltersSchema.parse({
    q: first(params.q) ?? "",
    status: first(params.status) ?? "active",
  });
}

/* Coincidencia sin distinguir mayúsculas por nombre o especialidad. */
export function matchesTechnicianQuery(
  technician: { full_name: string; specialty: string | null },
  query: string,
): boolean {
  const term = query.trim().toLocaleLowerCase("es");
  if (!term) return true;
  return [technician.full_name, technician.specialty ?? ""].some((value) =>
    value.toLocaleLowerCase("es").includes(term),
  );
}
