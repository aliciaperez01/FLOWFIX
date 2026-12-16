import type { Database } from "@/types/supabase";

export type Role = Database["public"]["Enums"]["user_role"];

/* Área de inicio de cada rol (F-AUTH-3). */
export const ROLE_HOME: Record<Role, string> = {
  admin: "/dashboard",
  technician: "/my-orders",
};

export function homeFor(role: Role): string {
  return ROLE_HOME[role];
}

/* RN-14: pantalla de doble factor de un admin no demo según tenga o no factor TOTP verificado. */
export function mfaPathFor(hasVerifiedTotp: boolean): string {
  return hasVerifiedTotp ? "/mfa/verify" : "/mfa/setup";
}
