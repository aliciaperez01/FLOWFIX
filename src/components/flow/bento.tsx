import type * as React from "react";

import { cn } from "@/lib/utils";

/*
 * Panel en bento (§6.4): tarjetas neomórficas en rejilla
 * 4 columnas → 2 (≤ 1100px) → 1 (≤ 560px).
 */

export function BentoGrid({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="bento-grid"
      className={cn(
        "grid grid-cols-1 gap-5 min-[561px]:grid-cols-2 min-[1101px]:grid-cols-4",
        className,
      )}
      {...props}
    />
  );
}

/* Ancho en columnas de la rejilla de 4; en 2 columnas se adapta solo. */
const SPAN: Record<1 | 2 | 4, string> = {
  1: "",
  2: "min-[561px]:col-span-2",
  4: "min-[561px]:col-span-2 min-[1101px]:col-span-4",
};

type BentoCardProps = React.ComponentProps<"article"> & {
  span?: 1 | 2 | 4;
  /* El panel principal (semana) usa el radio grande. */
  featured?: boolean;
};

export function BentoCard({ span = 1, featured = false, className, ...props }: BentoCardProps) {
  return (
    <article
      data-slot="bento-card"
      className={cn(
        "flex min-w-0 flex-col gap-3.5 bg-surface px-5 py-4.5 neo-raised transition-colors",
        featured ? "rounded-lg px-5.5 py-5" : "rounded-md",
        SPAN[span],
        className,
      )}
      {...props}
    />
  );
}

/* Etiqueta y valor grandes de las tarjetas de indicador. */
export function BentoStat({
  label,
  value,
  labelId,
}: {
  label: string;
  value: React.ReactNode;
  labelId?: string;
}) {
  return (
    <div>
      <p id={labelId} className="text-xs font-medium text-muted-foreground">
        {label}
      </p>
      <p className="text-[1.625rem] leading-tight font-semibold text-text-strong tabular-nums">
        {value}
      </p>
    </div>
  );
}
