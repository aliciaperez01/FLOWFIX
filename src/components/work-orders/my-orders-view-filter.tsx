import Link from "next/link";

import { cn } from "@/lib/utils";
import type { MyOrdersView } from "@/lib/validation/work-orders";

const VIEW_LABEL: Record<MyOrdersView, string> = {
  active: "Activas",
  completed: "Completadas",
  all: "Todas",
};

/*
 * Filtro de /my-orders (F-OT-4) como enlaces (?view=): se puede compartir y
 * funciona sin JavaScript. Control segmentado de la guía (§6.4).
 */
export function MyOrdersViewFilter({ view }: { view: MyOrdersView }) {
  return (
    <nav aria-label="Filtrar mis órdenes">
      <ul className="flex w-full gap-1 rounded-md p-1 neo-inset sm:inline-flex sm:w-auto">
        {(Object.keys(VIEW_LABEL) as MyOrdersView[]).map((option) => (
          <li key={option} className="flex-1 sm:flex-none">
            <Link
              href={option === "active" ? "/my-orders" : `/my-orders?view=${option}`}
              aria-current={option === view ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center justify-center rounded-sm px-4 text-sm text-muted-foreground transition-[color,background-color,box-shadow] hover:text-text-strong",
                option === view && "bg-surface font-medium text-text-strong neo-soft",
              )}
            >
              {VIEW_LABEL[option]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
