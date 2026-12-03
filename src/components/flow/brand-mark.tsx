import { useId } from "react";

import { cn } from "@/lib/utils";

/*
 * Logo FlowFix (ARCHITECTURE §6.6). Trazado copiado de
 * public/brand/flowfix-simbolo.svg (fuente única): si cambia allí, cambia aquí.
 * El símbolo es decorativo (aria-hidden); el nombre accesible lo da el
 * wordmark, que es texto real.
 */

const TOP_WING = "M16 62C16 34 32 14 60 14H112C107 32 95 42 76 42H52C36 42 24 50 16 62Z";
const BOTTOM_WING =
  "M16 106C16 72 32 50 58 50H94C90 64 80 74 64 74H48C36 74 28 84 25 98C24 104 20 108 16 106Z";

export function BrandMark({ className }: { className?: string }) {
  // Id único: puede haber más de un símbolo en la misma página.
  const gradientId = `flowfix-grad-${useId().replace(/:/g, "")}`;
  const fill = `url(#${gradientId})`;
  return (
    <svg
      viewBox="0 0 120 120"
      aria-hidden="true"
      focusable="false"
      className={cn("shrink-0", className)}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" style={{ stopColor: "var(--brand-from)" }} />
          <stop offset="1" style={{ stopColor: "var(--brand-to)" }} />
        </linearGradient>
      </defs>
      <path fill={fill} d={TOP_WING} />
      <path fill={fill} opacity={0.85} d={BOTTOM_WING} />
    </svg>
  );
}

/* «Flow» 600 + «Fix» 500, sin espaciado extra. El color de «Flow» lo hereda. */
export function Wordmark({
  className,
  fixClassName = "text-brand-fix",
}: {
  className?: string;
  fixClassName?: string;
}) {
  return (
    <span className={cn("font-semibold", className)}>
      Flow<span className={cn("font-medium", fixClassName)}>Fix</span>
    </span>
  );
}
