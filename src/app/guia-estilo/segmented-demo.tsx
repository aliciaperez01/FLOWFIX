"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

/* Control segmentado de la guía (neo hundido con el activo en neo suave). */
export function SegmentedDemo({
  label,
  options,
  initial,
}: {
  label: string;
  options: readonly string[];
  initial: string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <div role="group" aria-label={label} className="inline-flex gap-1 rounded-md p-1 neo-inset">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === value}
          onClick={() => setValue(option)}
          className={cn(
            "rounded-sm px-3 py-1.5 text-sm text-muted-foreground transition-[color,background-color,box-shadow] hover:text-text-strong",
            option === value && "bg-surface font-medium text-text-strong neo-soft",
          )}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
