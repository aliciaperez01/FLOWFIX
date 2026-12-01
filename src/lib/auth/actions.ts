"use server";

import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { loginSchema } from "@/lib/validation/auth";
import { homeFor } from "./roles";

export type LoginState = { error: string | null; email: string };

/* Mensaje único: no revela si el email existe (CA-3). */
const GENERIC_ERROR = "Email o contraseña incorrectos.";

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const email = typeof formData.get("email") === "string" ? String(formData.get("email")) : "";
  if (!parsed.success) return { error: GENERIC_ERROR, email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) return { error: GENERIC_ERROR, email };

  // El rol sale de `profiles`, nunca del formulario ni de los metadatos del usuario.
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    return { error: GENERIC_ERROR, email };
  }

  redirect(homeFor(profile.role));
}

/* Cierra la sesión en Supabase (invalida el refresh token) y vuelve a /login (CA-5). */
export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
