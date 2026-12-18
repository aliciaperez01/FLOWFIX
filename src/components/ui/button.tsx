import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

/*
 * Botones FlowFix (§6.2, §6.4):
 * - default: acción principal, azul pizarra con texto azul hielo.
 * - neo: acción secundaria, neomorfismo elevado que se hunde al pulsar.
 * - ghost: acción terciaria, texto de estructura con tinte lavanda al pasar.
 * El foco usa el anillo global (:focus-visible en globals.css).
 */
const buttonVariants = cva(
  "group/button inline-flex max-w-full shrink-0 items-center justify-center gap-2 rounded-md border border-transparent text-sm font-medium transition-[color,background-color,box-shadow,opacity] select-none disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active disabled:hover:bg-primary",
        neo: "bg-surface text-text neo-raised hover:text-text-strong active:neo-inset disabled:active:neo-raised",
        ghost:
          "bg-transparent text-struct hover:bg-accent/25 active:bg-accent/40 aria-expanded:bg-accent/25 disabled:hover:bg-transparent",
        outline:
          "border-line-strong bg-panel text-text-strong hover:border-struct active:bg-muted aria-expanded:bg-muted",
        destructive:
          "bg-p-urgent/12 text-err-fg hover:bg-p-urgent/20 active:bg-p-urgent/28",
        link: "text-struct underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-9 px-4",
        sm: "min-h-8 px-3 text-xs",
        lg: "min-h-10 px-5",
        icon: "size-9",
        "icon-sm": "size-8 rounded-sm",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
