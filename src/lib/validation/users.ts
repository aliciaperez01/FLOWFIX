import { z } from "@/lib/validation/zod";

/* Texto opcional: recorta espacios y guarda null si queda vacío. */
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => (value === "" ? null : value));

export const USER_ROLES = ["admin", "technician"] as const;
export type UserRole = (typeof USER_ROLES)[number];

/*
 * Alta de usuario (F-USR-2). La contraseña temporal la comunica el admin.
 * Mínimo 10 con minúscula, mayúscula, número y símbolo (como Supabase cloud); máximo 72 porque Supabase Auth (bcrypt) no admite más.
 * `phone` y `specialty` solo se usan si el rol es técnico.
 */
export const userSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(1, "Escribe el nombre del usuario.")
    .max(200, "El nombre no puede superar los 200 caracteres."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Escribe el email.")
    .max(254, "El email no puede superar los 254 caracteres.")
    .pipe(z.email("Escribe un email válido.")),
  role: z.enum(USER_ROLES, "Elige un rol."),
  password: z
    .string()
    .max(72, "La contraseña temporal no puede superar los 72 caracteres.")
    .superRefine((value, ctx) => {
      const missing: string[] = [];
      if (value.length < 10) missing.push("al menos 10 caracteres");
      if (!/[a-z]/.test(value)) missing.push("una minúscula");
      if (!/[A-Z]/.test(value)) missing.push("una mayúscula");
      if (!/[0-9]/.test(value)) missing.push("un número");
      if (!/[!@#$%^&*()_+\-=\[\]{};'\\:"|<>?,./`~]/.test(value)) missing.push("un símbolo");
      if (missing.length > 0) {
        ctx.addIssue({
          code: "custom",
          message: `La contraseña temporal necesita ${missing.join(", ")}.`,
        });
      }
    }),
  phone: optionalText(30, "El teléfono no puede superar los 30 caracteres."),
  specialty: optionalText(100, "La especialidad no puede superar los 100 caracteres."),
});

export type UserInput = z.infer<typeof userSchema>;
export type UserField = keyof UserInput;
export const USER_FIELDS = [
  "full_name",
  "email",
  "role",
  "password",
  "phone",
  "specialty",
] as const satisfies readonly UserField[];

/* z.guid y no z.uuid: los ids del seed no siguen la variante RFC 4122. */
export const userIdSchema = z.guid();

/* Filtros de la lista (?q=&status=): cualquier valor desconocido vuelve al valor por defecto. */
export const USER_STATUS_FILTERS = ["active", "inactive", "all"] as const;
export type UserStatusFilter = (typeof USER_STATUS_FILTERS)[number];

export const userFiltersSchema = z.object({
  q: z.string().trim().max(100).catch(""),
  status: z.enum(USER_STATUS_FILTERS).catch("active"),
});

export type UserFilters = z.infer<typeof userFiltersSchema>;

/* searchParams puede traer arrays: se toma el primer valor. */
export function parseUserFilters(params: Record<string, string | string[] | undefined>): UserFilters {
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  return userFiltersSchema.parse({
    q: first(params.q) ?? "",
    status: first(params.status) ?? "active",
  });
}

/* Coincidencia sin distinguir mayúsculas por nombre o email. */
export function matchesUserQuery(user: { full_name: string; email: string }, query: string): boolean {
  const term = query.trim().toLocaleLowerCase("es");
  if (!term) return true;
  return [user.full_name, user.email].some((value) => value.toLocaleLowerCase("es").includes(term));
}

export function matchesUserStatus(user: { is_active: boolean }, status: UserStatusFilter): boolean {
  if (status === "all") return true;
  return user.is_active === (status === "active");
}
