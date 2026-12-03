import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { activityHref, type ActivityFilters } from "@/lib/activity/filters";

/* Paginación por enlaces (?page=), conservando los filtros. Sin JavaScript. */
export function ActivityPagination({
  filters,
  page,
  pageCount,
}: {
  filters: ActivityFilters;
  page: number;
  pageCount: number;
}) {
  if (pageCount <= 1 && page <= 1) return null;
  const hasPrev = page > 1;
  const hasNext = page < pageCount;

  return (
    <nav aria-label="Paginación del registro" className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
        Página {page} de {pageCount}
      </p>
      <div className="flex gap-2">
        {hasPrev ? (
          <Button asChild variant="outline">
            <Link href={activityHref(filters, Math.min(page - 1, pageCount))} rel="prev">
              <ChevronLeft aria-hidden="true" />
              Anterior
            </Link>
          </Button>
        ) : (
          <Button variant="outline" disabled>
            <ChevronLeft aria-hidden="true" />
            Anterior
          </Button>
        )}
        {hasNext ? (
          <Button asChild variant="outline">
            <Link href={activityHref(filters, page + 1)} rel="next">
              Siguiente
              <ChevronRight aria-hidden="true" />
            </Link>
          </Button>
        ) : (
          <Button variant="outline" disabled>
            Siguiente
            <ChevronRight aria-hidden="true" />
          </Button>
        )}
      </div>
    </nav>
  );
}
