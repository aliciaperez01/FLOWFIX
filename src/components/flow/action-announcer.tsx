"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { CheckCircle2 } from "lucide-react";

/*
 * Mensaje de resultado de la última acción (alta, edición, baja). Vive fuera de
 * los diálogos y de las filas: así sigue visible y se anuncia (role="status")
 * aunque el diálogo se cierre o la fila salga del filtro actual.
 * Compartido por las pantallas de gestión (clientes, técnicos).
 */
const AnnounceContext = createContext<(message: string) => void>(() => {});

export function useAnnounce() {
  return useContext(AnnounceContext);
}

export function ActionAnnouncer({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);

  return (
    <AnnounceContext value={setMessage}>
      <p role="status" className="min-h-0 empty:hidden">
        {message ? (
          <span className="flex items-center gap-2 rounded-sm border border-ok-fg/40 bg-panel px-3 py-2 text-sm text-ok-fg">
            <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
            {message}
          </span>
        ) : null}
      </p>
      {children}
    </AnnounceContext>
  );
}

/*
 * Reenvía los avisos al ActionAnnouncer superior y además avisa a `onAnnounce`
 * (el modal del panel, #41, recarga el detalle tras una acción con éxito).
 */
export function AnnounceRelay({
  onAnnounce,
  children,
}: {
  onAnnounce: (message: string) => void;
  children: ReactNode;
}) {
  const announce = useAnnounce();
  const relay = (message: string) => {
    announce(message);
    onAnnounce(message);
  };
  return <AnnounceContext value={relay}>{children}</AnnounceContext>;
}
