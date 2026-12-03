"use client"; // Los límites de error son componentes cliente.

import { ErrorState } from "@/components/flow/error-state";

/*
 * Error al cargar una página del área de administración, dentro del menú (ARCHITECTURE §8). Solo se muestra
 * el `digest`; el detalle queda en el log del servidor.
 */
export default function AdminError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <ErrorState
      title="No se pudo cargar esta página"
      description="Ha ocurrido un error inesperado. Vuelve a intentarlo en unos segundos."
      digest={error instanceof Error ? error.digest : undefined}
      onRetry={() => retry()}
      homeHref="/dashboard"
    />
  );
}
