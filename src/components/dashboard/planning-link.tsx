import Link from "next/link";

import { cn } from "@/lib/utils";

/* «Ver planificación →» de las tarjetas del panel (#51): el calendario vive en `/planning`. */
export function PlanningLink({ className }: { className?: string }) {
  return (
    <Link
      href="/planning"
      className={cn(
        "inline-flex min-h-9 items-center rounded-sm px-1 text-xs font-semibold whitespace-nowrap text-struct hover:underline",
        className,
      )}
    >
      Ver planificación
      <span aria-hidden="true">&nbsp;→</span>
    </Link>
  );
}
