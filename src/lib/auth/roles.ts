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
