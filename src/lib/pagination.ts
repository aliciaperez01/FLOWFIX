import { z } from "@/lib/validation/zod";

/*
 * Paginación de las listas compactas (#48): ~10 filas por página para que la
 * lista quepa sin scroll vertical a 1280 px. El número de página va en la URL
 * (?page=) junto a los filtros.
 */
export const LIST_PAGE_SIZE = 10;

/* Clientes: tarjetas altas, 6 por página (ARCHITECTURE §6.4). */
export const CLIENTS_PAGE_SIZE = 6;

const pageSchema = z.coerce.number().int().min(1).max(100000).catch(1);

/* ?page= de searchParams (puede traer arrays: se toma el primero). Lo no válido vuelve a 1. */
export function parsePage(value: string | string[] | undefined): number {
  return pageSchema.parse((Array.isArray(value) ? value[0] : value) ?? 1);
}

export type Paginated<T> = { items: T[]; page: number; pageCount: number; total: number };

/* Recorta una lista ya cargada. Una página fuera de rango se acota a la última. */
export function paginate<T>(items: readonly T[], page: number, size = LIST_PAGE_SIZE): Paginated<T> {
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, page), pageCount);
  const start = (current - 1) * size;
  return { items: items.slice(start, start + size), page: current, pageCount, total };
}

/* URL de la lista con sus filtros (los vacíos no se escriben) y la página (la 1 no se escribe). */
export function listHref(path: string, params: Record<string, string>, page = 1): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  if (page > 1) search.set("page", String(page));
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}
