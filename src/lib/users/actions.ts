"use server";

import { revalidatePath } from "next/cache";

import { requireRole } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { classifyDbError } from "@/lib/errors/db";
import { logServerError } from "@/lib/errors/log";
import {
  RATE_LIMITS,
  checkRateLimit,
  logRateLimited,
  rateLimitKeys,
  retryMinutes,
} from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { USER_FIELDS, userIdSchema, userSchema, type UserField } from "@/lib/validation/users";

export type UserFormState = {
  status: "idle" | "error" | "success";
  message: string | null;
  fieldErrors: Partial<Record<UserField, string>>;
  /* Lo enviado (sin la contraseña), para no perderlo si hay error. */
  values: Partial<Record<UserField, string>>;
};

export type UserStatusState = { status: "idle" | "error" | "success"; message: string | null };

const GENERIC_ERROR = "No se pudo crear el usuario. Inténtalo de nuevo.";
const STATUS_ERROR = "No se pudo cambiar el acceso. Inténtalo de nuevo.";
const NOT_FOUND = "El usuario ya no existe.";
const FORBIDDEN = "No tienes permiso para gestionar usuarios.";
const SELF_BLOCK = "No puedes bloquear tu propio acceso.";
const EMAIL_TAKEN = "Ya existe un usuario con este email.";
const OWNER_BLOCK = "No se puede bloquear al administrador principal.";
/* RN-13: 10 altas por hora por admin. */
const rateLimitedMessage = (minutes: number) =>
  `Has creado demasiados usuarios en poco tiempo. Espera ${minutes} min e inténtalo de nuevo.`;

/* Bloqueo en Supabase Auth: ~100 años equivale a indefinido; "none" lo levanta. */
const BAN_FOREVER = "876000h";
const BAN_NONE = "none";

/* Categoría del error de la RPC (ARCHITECTURE §8) → mensaje del módulo. */
function rpcErrorMessage(error: unknown, fallback: string): string {
  switch (classifyDbError(error)) {
    case "forbidden":
      return FORBIDDEN;
    case "not_found":
      return NOT_FOUND;
    case "rule":
      /* Solo el 23514 de `set_user_active` significa autobloqueo; otra regla (P0001) es genérica. */
      return (error as { code?: string }).code === "23514" ? SELF_BLOCK : fallback;
    default:
      return fallback;
  }
}

function readValues(formData: FormData): Partial<Record<UserField, string>> {
  const values: Partial<Record<UserField, string>> = {};
  for (const field of USER_FIELDS) {
    const raw = formData.get(field);
    values[field] = typeof raw === "string" ? raw : "";
  }
  return values;
}

/* Nunca se devuelve la contraseña al cliente. */
function withoutPassword(values: Partial<Record<UserField, string>>) {
  const { password: _password, ...rest } = values;
  void _password;
  return rest;
}

/*
 * Alta de usuario (F-USR-2), todo o nada:
 * 1. Crea el usuario en Supabase Auth con la clave de administrador (email confirmado).
 * 2. RPC `register_user_profile` con la sesión del admin: crea `profiles`,
 *    `technicians` si es técnico y registra `create` (RN-04), en una transacción.
 * 3. Si el paso 2 falla, borra el usuario de Auth (única excepción al borrado físico).
 * Solo admin: guard (RN-05), comprobación en la función y RLS.
 */
export async function createUserAction(_prev: UserFormState, formData: FormData): Promise<UserFormState> {
  const currentUser = await requireRole("admin");
  const raw = readValues(formData);
  const values = withoutPassword(raw);

  const parsed = userSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: UserFormState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as UserField;
      fieldErrors[field] ??= issue.message;
    }
    return { status: "error", message: "Revisa los campos marcados.", fieldErrors, values };
  }
  const { full_name, email, role, password } = parsed.data;
  const phone = role === "technician" ? parsed.data.phone : null;
  const specialty = role === "technician" ? parsed.data.specialty : null;

  // RN-13: se consume antes de crear nada en Supabase Auth.
  const rateKey = rateLimitKeys.userCreate(currentUser.id);
  const { limit, windowSeconds } = RATE_LIMITS.userCreate;
  const rate = await checkRateLimit(rateKey, limit, windowSeconds, { consume: true });
  if (!rate.ok) return { status: "error", message: GENERIC_ERROR, fieldErrors: {}, values };
  if (rate.limited) {
    logRateLimited("users.create.rate_limited", rateKey);
    return { status: "error", message: rateLimitedMessage(retryMinutes(rate.retryAfter)), fieldErrors: {}, values };
  }

  const admin = createAdminClient();
  const { data: created, error: authError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (authError || !created.user) {
    if (authError) logServerError("users.create.auth", authError);
    const code = authError?.code;
    if (code === "email_exists" || code === "user_already_exists") {
      return { status: "error", message: "Revisa los campos marcados.", fieldErrors: { email: EMAIL_TAKEN }, values };
    }
    if (code === "weak_password") {
      return {
        status: "error",
        message: "Revisa los campos marcados.",
        fieldErrors: { password: "La contraseña temporal no es válida. Usa al menos 8 caracteres." },
        values,
      };
    }
    return { status: "error", message: GENERIC_ERROR, fieldErrors: {}, values };
  }
  const userId = created.user.id;

  const supabase = await createClient();
  /* Los tipos generados no marcan los argumentos como nullables, pero la función admite null. */
  const { error: rpcError } = await supabase.rpc("register_user_profile", {
    p_user_id: userId,
    p_full_name: full_name,
    p_role: role,
    p_phone: phone as string,
    p_specialty: specialty as string,
  });
  if (rpcError) {
    // Deshace el alta en Auth para no dejar usuarios a medias.
    logServerError("users.create.profile", rpcError, { userId });
    const { error: rollbackError } = await admin.auth.admin.deleteUser(userId);
    if (rollbackError) logServerError("users.create.rollback", rollbackError, { userId });
    return { status: "error", message: rpcErrorMessage(rpcError, GENERIC_ERROR), fieldErrors: {}, values };
  }

  revalidatePath("/users");
  if (role === "technician") revalidatePath("/technicians");
  return {
    status: "success",
    message: `Usuario «${full_name}» creado. Comunícale su contraseña temporal.`,
    fieldErrors: {},
    values: {},
  };
}

/*
 * Bloquear y desbloquear el acceso (F-USR-3), sin borrar filas:
 * 1. Bloqueo en Supabase Auth (`ban_duration`): no puede iniciar sesión.
 * 2. RPC `set_user_active`: `profiles.is_active` (y `technicians.is_active` al
 *    bloquear) y registro en `activity_logs`, en una transacción.
 * 3. Si el paso 2 falla, se restaura el estado anterior en Auth.
 * El admin no puede bloquearse a sí mismo (aquí y en la función).
 * El admin principal (RN-12) no se toca: se comprueba antes del paso 1 para no
 * banearlo en Auth; la función y el trigger de `profiles` también lo rechazan.
 */
export async function setUserActiveAction(_prev: UserStatusState, formData: FormData): Promise<UserStatusState> {
  const currentUser = await requireRole("admin");
  const id = userIdSchema.safeParse(formData.get("id"));
  const active = formData.get("active");
  if (!id.success || (active !== "true" && active !== "false")) {
    return { status: "error", message: "Solicitud no válida." };
  }
  if (id.data === currentUser.id) return { status: "error", message: SELF_BLOCK };
  const isActive = active === "true";

  const supabase = await createClient();
  const { data: target, error: targetError } = await supabase
    .from("profiles")
    .select("is_owner")
    .eq("id", id.data)
    .maybeSingle();
  if (targetError) {
    logServerError("users.set_active.target", targetError, { userId: id.data });
    return { status: "error", message: STATUS_ERROR };
  }
  if (!target) return { status: "error", message: NOT_FOUND };
  if (target.is_owner) return { status: "error", message: OWNER_BLOCK };

  const admin = createAdminClient();
  const { error: authError } = await admin.auth.admin.updateUserById(id.data, {
    ban_duration: isActive ? BAN_NONE : BAN_FOREVER,
  });
  if (authError) {
    logServerError("users.set_active.auth", authError, { userId: id.data });
    return { status: "error", message: authError.code === "user_not_found" ? NOT_FOUND : STATUS_ERROR };
  }

  const { data: name, error } = await supabase.rpc("set_user_active", {
    p_user_id: id.data,
    p_active: isActive,
  });
  if (error) {
    logServerError("users.set_active", error, { userId: id.data });
    const { error: rollbackError } = await admin.auth.admin.updateUserById(id.data, {
      ban_duration: isActive ? BAN_FOREVER : BAN_NONE,
    });
    if (rollbackError) logServerError("users.set_active.rollback", rollbackError, { userId: id.data });
    return { status: "error", message: rpcErrorMessage(error, STATUS_ERROR) };
  }

  revalidatePath("/users");
  revalidatePath("/technicians");
  return {
    status: "success",
    message: isActive ? `Acceso de «${name}» desbloqueado.` : `Acceso de «${name}» bloqueado.`,
  };
}
