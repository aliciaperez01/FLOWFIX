import type { ReactNode } from "react";

/*
 * Cabecera común de las listas (#43): título y recuento a la izquierda, acción
 * principal a la derecha; la acción baja de línea solo si no cabe.
 */
export function ListHeader({
  title,
  summary,
  action,
}: {
  title: string;
  summary: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-col gap-1.5">
        <h1 className="text-2xl font-semibold text-text-strong">{title}</h1>
        <p className="text-sm text-muted-foreground">{summary}</p>
      </div>
      {action ? <div className="max-w-full shrink-0">{action}</div> : null}
    </header>
  );
}
