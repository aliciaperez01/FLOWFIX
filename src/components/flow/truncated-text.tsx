"use client";

import { useEffect, useRef, useState } from "react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/*
 * Texto largo recortado con «…» (nombres de clientes, técnicos, usuarios y
 * títulos de orden). El texto completo sigue en el DOM (lo lee el lector de
 * pantalla) y, solo si está recortado de verdad, aparece en un tooltip:
 * - al pasar el ratón por encima;
 * - con teclado: si está dentro de un enlace o botón, al enfocarlo
 *   (:focus-visible); si no, el propio texto pasa a ser enfocable.
 * El recorte se mide con ResizeObserver (cambia con el ancho de la columna).
 *
 * `multiline`: el llamador pone su propio line-clamp en className.
 */
export function TruncatedText({
  text,
  className,
  side = "top",
  multiline = false,
  "aria-hidden": ariaHidden,
}: {
  text: string;
  className?: string;
  side?: "top" | "right" | "bottom" | "left";
  multiline?: boolean;
  /* Cuando el enlace ya lleva una descripción completa para el lector de pantalla. */
  "aria-hidden"?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [truncated, setTruncated] = useState(false);
  const [hasHost, setHasHost] = useState(false);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [hostFocused, setHostFocused] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const measure = () =>
      setTruncated(el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);

    // Enlace o botón que contiene el texto: su foco de teclado abre el tooltip.
    const host = el.parentElement?.closest<HTMLElement>("a, button");
    setHasHost(Boolean(host));
    const onFocus = () => setHostFocused(host?.matches(":focus-visible") ?? false);
    const onBlur = () => setHostFocused(false);
    host?.addEventListener("focus", onFocus);
    host?.addEventListener("blur", onBlur);

    return () => {
      observer.disconnect();
      host?.removeEventListener("focus", onFocus);
      host?.removeEventListener("blur", onBlur);
    };
  }, [text]);

  const open = truncated && (hoverOpen || hostFocused);

  return (
    <Tooltip
      open={open}
      onOpenChange={(next) => {
        setHoverOpen(next);
        if (!next) setHostFocused(false); // Escape o clic también cierran el abierto por foco
      }}
    >
      <TooltipTrigger asChild>
        <span
          ref={ref}
          aria-hidden={ariaHidden || undefined}
          tabIndex={truncated && !hasHost && !ariaHidden ? 0 : undefined}
          className={cn("block min-w-0", !multiline && "truncate", "rounded-sm", className)}
        >
          {text}
        </span>
      </TooltipTrigger>
      <TooltipContent side={side}>{text}</TooltipContent>
    </Tooltip>
  );
}
