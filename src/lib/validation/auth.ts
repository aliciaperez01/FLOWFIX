import { z } from "@/lib/validation/zod";

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(200),
});

export type LoginInput = z.infer<typeof loginSchema>;

/* Código TOTP de 6 dígitos (RN-14). Se aceptan espacios al copiarlo de la app. */
export const mfaCodeSchema = z.object({
  code: z
    .string()
    .transform((v) => v.replace(/\s/g, ""))
    .pipe(z.string().regex(/^\d{6}$/)),
});

/* Activación: el factor recién creado (se comprueba en servidor que es del usuario). */
export const mfaSetupSchema = mfaCodeSchema.extend({
  factorId: z.uuid(),
});
