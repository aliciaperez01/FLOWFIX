import { SegmentedLinks } from "@/components/flow/filters";
import type { MyOrdersView } from "@/lib/validation/work-orders";

const VIEW_LABEL: Record<MyOrdersView, string> = {
  active: "Activas",
  completed: "Completadas",
  all: "Todas",
};

/*
 * Filtro de /my-orders (F-OT-4) como enlaces (?view=): se puede compartir y
 * funciona sin JavaScript. Control segmentado común (44px de alto, táctil).
 */
export function MyOrdersViewFilter({ view }: { view: MyOrdersView }) {
  return (
    <SegmentedLinks
      label="Filtrar tareas pendientes"
      size="lg"
      fullWidth
      items={(Object.keys(VIEW_LABEL) as MyOrdersView[]).map((option) => ({
        key: option,
        href: option === "active" ? "/my-orders" : `/my-orders?view=${option}`,
        label: VIEW_LABEL[option],
        current: option === view,
      }))}
    />
  );
}
