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
 * Abierto por foco, se separa hasta salir del enlace o botón para no taparlo.
 * El recorte se mide con ResizeObserver (cambia con el ancho de la columna).
 *
 * `multiline`: el llamador pone su propio line-clamp en className.
 */
type Side = "top" | "right" | "bottom" | "left";

/* Separación del tooltip respecto a lo que lo abre (la de TooltipContent). */
const TOOLTIP_GAP = 6;

/* Hueco mínimo en la ventana para colocar el tooltip encima o debajo, y a un lado. */
const ROOM_Y = 72;
const ROOM_X = 200;

type Placement = { side: Side; distance: number };

/*
 * Lado y distancia para que el tooltip quede fuera del enlace o botón enfocado.
 * Si arriba o abajo no cabe, va a un lado o, si tampoco, al lado contrario: el
 * cambio automático de Radix lo dejaría encima. En horizontal se usa la mayor
 * de las dos distancias, porque ahí Radix sí puede invertirlo.
 */
function placeOutside(text: HTMLElement, host: HTMLElement, side: Side): Placement {
  const inner = text.getBoundingClientRect();
  const outer = host.getBoundingClientRect();
  const distance = {
    top: Math.max(0, inner.top - outer.top),
    bottom: Math.max(0, outer.bottom - inner.bottom),
    right: Math.max(0, inner.left - outer.left, outer.right - inner.right),
  };
  const room = { top: outer.top, bottom: window.innerHeight - outer.bottom };
  if (side === "left" || side === "right") return { side, distance: distance.right };
  if (room[side] >= ROOM_Y) return { side, distance: distance[side] };
  if (Math.max(outer.left, window.innerWidth - outer.right) >= ROOM_X) {
    return { side: "right", distance: distance.right };
  }
  const opposite = side === "top" ? "bottom" : "top";
  return { side: opposite, distance: distance[opposite] };
}

export function TruncatedText({
  text,
  className,
  side = "top",
  focusSide = side,
  multiline = false,
  "aria-hidden": ariaHidden,
}: {
  text: string;
  className?: string;
  side?: Side;
  /* Lado al abrirse por foco, si dos textos de la misma tarjeta coincidirían. */
  focusSide?: Side;
  multiline?: boolean;
  /* Cuando el enlace ya lleva una descripción completa para el lector de pantalla. */
  "aria-hidden"?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [truncated, setTruncated] = useState(false);
  const [hasHost, setHasHost] = useState(false);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [focusPlacement, setFocusPlacement] = useState<Placement | null>(null);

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
    let frame = 0;
    const onFocus = () => {
      if (!host?.matches(":focus-visible")) return;
      // En el siguiente fotograma: el navegador desplaza la página después del evento de foco.
      frame = requestAnimationFrame(() => setFocusPlacement(placeOutside(el, host, focusSide)));
    };
    const onBlur = () => {
      cancelAnimationFrame(frame);
      setFocusPlacement(null);
    };
    host?.addEventListener("focus", onFocus);
    host?.addEventListener("blur", onBlur);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      host?.removeEventListener("focus", onFocus);
      host?.removeEventListener("blur", onBlur);
    };
  }, [text, focusSide]);

  const open = truncated && (hoverOpen || focusPlacement !== null);

  return (
    <Tooltip
      open={open}
      onOpenChange={(next) => {
        setHoverOpen(next);
        if (!next) setFocusPlacement(null); // Escape o clic también cierran el abierto por foco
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
      <TooltipContent side={focusPlacement?.side ?? side} sideOffset={TOOLTIP_GAP + (focusPlacement?.distance ?? 0)}>
        {text}
      </TooltipContent>
    </Tooltip>
  );
}
