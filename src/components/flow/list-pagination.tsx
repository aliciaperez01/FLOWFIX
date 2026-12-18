import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";

/*
 * Paginación por enlaces (?page=) de las listas (#48), conservando los filtros.
 * Sin JavaScript. No se pinta si todo cabe en una página.
 */
export function ListPagination({
  label,
  page,
  pageCount,
  prevHref,
  nextHref,
}: {
  label: string;
  page: number;
  pageCount: number;
  prevHref: string;
  nextHref: string;
}) {
  if (pageCount <= 1 && page <= 1) return null;
  const hasPrev = page > 1;
  const hasNext = page < pageCount;

  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
        Página {page} de {pageCount}
      </p>
      <div className="flex min-w-0 flex-wrap gap-2">
        {hasPrev ? (
          <Button asChild variant="outline" size="sm">
            <Link href={prevHref} rel="prev">
              <ChevronLeft aria-hidden="true" />
              Anterior
            </Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled>
            <ChevronLeft aria-hidden="true" />
            Anterior
          </Button>
        )}
        {hasNext ? (
          <Button asChild variant="outline" size="sm">
            <Link href={nextHref} rel="next">
              Siguiente
              <ChevronRight aria-hidden="true" />
            </Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled>
            Siguiente
            <ChevronRight aria-hidden="true" />
          </Button>
        )}
      </div>
    </nav>
  );
}
