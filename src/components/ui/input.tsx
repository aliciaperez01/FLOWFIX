import * as React from "react"
import { cn } from "@/lib/utils"

/* Minimalismo: borde --line-strong, foco con borde pizarra y anillo lavanda de 3px. */

/* Fecha: con el foco en el icono del calendario el campo no cumple :focus-visible, pero sí :focus-within. */
const DATE_TYPES = ["date", "datetime-local"]
const DATE_FOCUS = "px-[min(0.625rem,3.2vw)] focus-within:border-struct focus-within:ring-3 focus-within:ring-accent/55"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-9 w-full min-w-0 rounded-sm border border-input bg-panel px-2.5 py-2 text-sm text-text-strong transition-[border-color,box-shadow] outline-none placeholder:text-muted-foreground hover:border-struct focus-visible:border-struct focus-visible:ring-3 focus-visible:ring-accent/55 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-50 disabled:hover:border-input aria-invalid:border-p-urgent aria-invalid:hover:border-p-urgent file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-text-strong",
        type && DATE_TYPES.includes(type) && DATE_FOCUS,
        className
      )}
      {...props}
    />
  )
}

export { Input }
