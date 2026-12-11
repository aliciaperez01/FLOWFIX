import { Check, FilePen, Send, X, type LucideIcon } from "lucide-react";

import { QUOTE_STATUS_LABEL, type QuoteStatus } from "@/lib/billing/validation";
import { cn } from "@/lib/utils";

/* Estado del presupuesto (F-PRE-2): siempre icono + texto, como el de las órdenes (§6.3). */
const STYLE: Record<QuoteStatus, { icon: LucideIcon; className: string }> = {
  draft: { icon: FilePen, className: "bg-line/80 text-text-strong" },
  sent: { icon: Send, className: "bg-accent/38 text-text-strong" },
  accepted: { icon: Check, className: "bg-ok-fg/18 text-ok-fg" },
  rejected: { icon: X, className: "border border-line-strong bg-transparent text-muted-foreground" },
};

export function QuoteStatusBadge({ status, className }: { status: QuoteStatus; className?: string }) {
  const { icon: Icon, className: tone } = STYLE[status];
  return (
    <span
      data-status={status}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-2 text-xs font-medium whitespace-nowrap",
        tone,
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-3 shrink-0" strokeWidth={2.25} />
      {QUOTE_STATUS_LABEL[status]}
    </span>
  );
}
