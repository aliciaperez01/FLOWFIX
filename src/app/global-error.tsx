"use client"; // Los límites de error son componentes cliente.

import { ErrorState } from "@/components/flow/error-state";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

/*
 * Fallo del layout raíz (ARCHITECTURE §8). Sustituye al layout: define su
 * propio <html>/<body>, carga los estilos y aplica el tema guardado.
 */
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="es" suppressHydrationWarning className="antialiased">
      <head>
        <title>Error · FlowFix</title>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <ErrorState
          title="FlowFix no está disponible"
          description="Ha ocurrido un error inesperado. Vuelve a intentarlo en unos segundos."
          digest={error instanceof Error ? error.digest : undefined}
          onRetry={() => retry()}
          fullScreen
        />
      </body>
    </html>
  );
}
