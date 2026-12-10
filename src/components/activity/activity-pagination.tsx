import { ListPagination } from "@/components/flow/list-pagination";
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
  return (
    <ListPagination
      label="Paginación del registro"
      page={page}
      pageCount={pageCount}
      prevHref={activityHref(filters, Math.min(page - 1, pageCount))}
      nextHref={activityHref(filters, page + 1)}
    />
  );
}
