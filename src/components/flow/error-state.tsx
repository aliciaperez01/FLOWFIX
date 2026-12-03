"use client";

import Link from "next/link";
import { useEffect, useId, useRef } from "react";
import { RotateCw, SearchX, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/*
 * Pantalla de error y de «no encontrado» (ARCHITECTURE §8). Solo muestra texto
 * propio en español y, si existe, el `digest` como código de referencia para
 * cruzarlo con el log del servidor; nunca el mensaje técnico del error.
 * El foco pasa al título al aparecer para que el lector de pantalla lo anuncie.
 */
type ErrorStateProps = {
  variant?: "error" | "not-found";
  title: string;
  description: string;
  digest?: string;
  onRetry?: () => void;
  homeHref?: string;
  homeLabel?: string;
  /* Pantalla completa (fuera del menú) o dentro del área de contenido. */
  fullScreen?: boolean;
};

export function ErrorState({
  variant = "error",
  title,
  description,
  digest,
  onRetry,
  homeHref = "/",
  homeLabel = "Ir al inicio",
  fullScreen = false,
}: ErrorStateProps) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const Icon = variant === "not-found" ? SearchX : TriangleAlert;
  /* Dentro del menú ya hay un <main id="contenido">; fuera, esta pantalla lo aporta. */
  const Container = fullScreen ? "main" : "div";

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <Container
      id={fullScreen ? "contenido" : undefined}
      className={cn(
        "flex w-full items-center justify-center px-4 py-10 sm:px-6",
        fullScreen ? "min-h-dvh bg-bg" : "min-h-[60vh]",
      )}
    >
      <section aria-labelledby={headingId} className="flex w-full max-w-md flex-col items-center gap-4 rounded-md bg-panel p-6 text-center neo-raised sm:p-8">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-12 items-center justify-center rounded-full neo-inset",
            variant === "not-found" ? "text-struct" : "text-err-fg",
          )}
        >
          <Icon className="size-6" />
        </span>

        <h1
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className="text-xl font-semibold text-text-strong outline-none sm:text-2xl"
        >
          {title}
        </h1>
        <p className="text-sm text-muted-foreground">{description}</p>

        {digest ? (
          <p className="text-xs text-muted-foreground">
            Código de referencia:{" "}
            <code className="rounded-sm bg-surface px-1.5 py-0.5 font-mono text-text select-all">{digest}</code>
          </p>
        ) : null}

        <div className="mt-2 flex w-full flex-col-reverse gap-3 sm:w-auto sm:flex-row sm:justify-center">
          <Button asChild variant={onRetry ? "neo" : "default"}>
            <Link href={homeHref}>{homeLabel}</Link>
          </Button>
          {onRetry ? (
            <Button type="button" onClick={onRetry}>
              <RotateCw aria-hidden="true" />
              Reintentar
            </Button>
          ) : null}
        </div>
      </section>
    </Container>
  );
}
