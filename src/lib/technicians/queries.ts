import { requireRole } from "@/lib/auth/session";
import { logServerError } from "@/lib/errors/log";
import { createClient } from "@/lib/supabase/server";
import { matchesTechnicianQuery, type TechnicianFilters } from "@/lib/validation/technicians";

export type TechnicianRow = {
  id: string;
  profile_id: string;
  full_name: string;
  phone: string | null;
  specialty: string | null;
  is_active: boolean;
};

const TECHNICIAN_COLUMNS = "id, profile_id, phone, specialty, is_active, profile:profiles!inner(full_name)";

/*
 * Lista de técnicos para el admin (F-TEC-1) con el nombre de `profiles`.
 * Guard aquí además de en la página (RN-05); la RLS es la segunda barrera.
 * El estado se filtra en la BD; la búsqueda (nombre o especialidad) se hace en
 * el servidor sobre ese resultado, porque PostgREST no combina en un mismo
 * `or()` columnas de la tabla y de la relación embebida.
 */
export async function listTechnicians(filters: TechnicianFilters): Promise<TechnicianRow[]> {
  await requireRole("admin");
  const supabase = await createClient();

  let query = supabase.from("technicians").select(TECHNICIAN_COLUMNS).limit(500);
  if (filters.status !== "all") query = query.eq("is_active", filters.status === "active");

  const { data, error } = await query;
  if (error) {
    logServerError("technicians.list", error);
    throw new Error("No se pudo cargar la lista de técnicos.");
  }

  return data
    .map(({ profile, ...technician }) => ({ ...technician, full_name: profile.full_name }))
    .filter((technician) => matchesTechnicianQuery(technician, filters.q))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "es"));
}
