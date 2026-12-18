import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { isAuthUnavailable } from "@/lib/auth/unavailable";
import type { Database } from "@/types/supabase";
import { supabaseEnv } from "./env";

/* Rutas accesibles sin sesión. `/guia-estilo` es la referencia visual de desarrollo. */
const PUBLIC_PATHS = ["/login", "/guia-estilo"];

function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/*
 * Refresca la sesión de Supabase (reescribe las cookies si el token rota) y
 * redirige a /login a quien no tiene sesión. Si Auth no responde, deja pasar:
 * el guard de la página vuelve a comprobarla y nunca da acceso sin ella. No comprueba roles: eso lo hacen
 * los layouts de cada grupo y los guards de las Server Actions (src/lib/auth).
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, anonKey } = supabaseEnv();

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // No meter código entre la creación del cliente y getClaims (lo exige @supabase/ssr).
  const { data, error } = await supabase.auth.getClaims();
  const hasSession = Boolean(data?.claims?.sub);

  if (!hasSession && !isAuthUnavailable(error) && !isPublic(request.nextUrl.pathname)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    const redirect = NextResponse.redirect(loginUrl);
    // Conserva las cookies que haya limpiado Supabase (sesión caducada).
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  return response;
}
