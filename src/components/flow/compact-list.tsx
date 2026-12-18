"use client";

import { useRef, useState, type ReactNode, type RefObject } from "react";
import { CircleCheck, CircleSlash, Lock } from "lucide-react";

import { AnnounceRelay, StatusMessage } from "@/components/flow/action-announcer";
import { TruncatedText } from "@/components/flow/truncated-text";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/*
 * Listas compactas (#48), con el método de «Pendientes de asignar» del panel:
 * - cada elemento es una fila neo hundida que se eleva al pasar el ratón o con
 *   el foco dentro (sin movimiento con reduced-motion);
 * - toda la fila es un botón (patrón «stretched»: su ::after cubre la fila) que
 *   abre el detalle en un modal, sin navegar;
 * - las acciones secundarias son controles hermanos por encima (z-10), nunca
 *   anidados dentro del botón.
 * La lista es @container: las columnas dependen de su ancho en rem, no del
 * viewport, y así se reorganizan también con el texto ampliado (WCAG 1.4.4).
 */

export function CompactList({
  id,
  label,
  empty,
  children,
}: {
  /* Para aria-controls de un plegado (§6.4). */
  id?: string;
  label: string;
  empty: string | null;
  children: ReactNode;
}) {
  if (empty) {
    return (
      <p className="rounded-md px-4 py-8 text-center text-sm text-muted-foreground neo-inset">{empty}</p>
    );
  }
  return (
    <ul id={id} className="@container flex flex-col gap-1.5" aria-label={label}>
      {children}
    </ul>
  );
}

export function CompactRow({
  urgent = false,
  className,
  children,
  ...data
}: {
  urgent?: boolean;
  className?: string;
  children: ReactNode;
} & { [key: `data-${string}`]: string | undefined }) {
  return (
    <li
      {...data}
      className={cn(
        "group relative grid items-center gap-x-3 gap-y-0.5 rounded-sm py-1.5 pr-2 pl-3 neo-inset outline-2 -outline-offset-2 transition-[transform,box-shadow,outline-color] duration-200 ease-out hover:-translate-y-0.5 hover:neo-soft focus-within:-translate-y-0.5 focus-within:neo-soft motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:focus-within:translate-y-0",
        urgent
          ? "outline-p-urgent"
          : "outline-transparent hover:outline-struct/60 focus-within:outline-struct/60",
        className,
      )}
    >
      {children}
    </li>
  );
}

/* Texto principal de la fila como botón; su ::after cubre toda la fila (z-0); el texto queda encima. */
export function RowTrigger({
  text,
  onOpen,
  className,
}: {
  text: string;
  onOpen: (trigger: HTMLElement) => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(event) => onOpen(event.currentTarget)}
      className={cn(
        "block max-w-full min-w-0 rounded-sm text-left text-sm font-medium text-text-strong group-hover:text-struct after:absolute after:inset-0 after:rounded-sm after:content-['']",
        className,
      )}
    >
      {/* Por encima del ::after (z-1): el hover llega al disparador del tooltip (#40) y el clic sigue siendo del botón. */}
      <TruncatedText text={text} className="relative z-1" />
    </button>
  );
}

/* Control hermano por encima de la superposición del botón de fila. */
export function RowActions({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("relative z-10 flex justify-end gap-2", className)}>{children}</div>;
}

/* Texto secundario de la fila (recortado con «…»; el completo está en el modal). */
export function RowMeta({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("min-w-0 truncate text-xs text-muted-foreground", className)}>{children}</div>;
}

/*
 * Estado del modal de detalle de una lista cuyas filas ya están cargadas.
 * El elemento se busca por id en las filas actuales: tras una acción, la
 * revalidación trae los datos nuevos; si la fila sale del filtro, el modal se cierra.
 */
export function useRowDialog<T extends { id: string }>(items: readonly T[]) {
  const [id, setId] = useState<string | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const selected = id ? (items.find((item) => item.id === id) ?? null) : null;

  return {
    selected,
    open(next: string, trigger: HTMLElement) {
      returnFocusRef.current = trigger;
      setId(next);
    },
    close() {
      setId(null);
    },
    returnFocusRef,
  };
}

/*
 * Modal de detalle (vidrio, §6) con el mismo tamaño y animación que el del panel (#41).
 * Mientras está abierto, Radix oculta (aria-hidden) el aviso de la página: los
 * avisos de las acciones de dentro se reenvían a la página y se repiten aquí.
 */
export function RowDialog({
  open,
  onClose,
  returnFocusRef,
  title,
  eyebrow,
  description,
  badges,
  children,
}: {
  open: boolean;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
  title: string;
  eyebrow?: ReactNode;
  description: string;
  badges?: ReactNode;
  children?: ReactNode;
}) {
  const [message, setMessage] = useState<string | null>(null);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        setMessage(null);
        onClose();
      }}
    >
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] sm:max-w-xl sm:p-6"
        onCloseAutoFocus={(event) => {
          const target = returnFocusRef.current;
          if (target?.isConnected) {
            event.preventDefault();
            target.focus();
          }
          returnFocusRef.current = null;
        }}
      >
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <DialogHeader className="pr-10">
            {eyebrow}
            <DialogTitle className="text-xl break-words">{title}</DialogTitle>
            <DialogDescription className="sr-only">{description}</DialogDescription>
            {badges ? <div className="flex flex-wrap items-center gap-2">{badges}</div> : null}
          </DialogHeader>
          <StatusMessage message={message} />
          <AnnounceRelay onAnnounce={setMessage}>{children}</AnnounceRelay>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* Datos del elemento en el modal. */
export function DetailList({ children }: { children: ReactNode }) {
  return (
    <dl className="grid grid-cols-1 gap-3 rounded-md border border-line bg-panel p-4 sm:grid-cols-2">{children}</dl>
  );
}

export function DetailField({
  label,
  wide = false,
  children,
}: {
  label: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-0.5", wide && "sm:col-span-2")}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words text-text-strong tabular-nums">
        {children ?? <span className="text-muted-foreground">—</span>}
      </dd>
    </div>
  );
}

/* Estado activo/inactivo con icono + texto (no solo color, §6.3). */
export function ActiveBadge({ active, inactiveLabel = "Inactivo" }: { active: boolean; inactiveLabel?: "Inactivo" | "Bloqueado" }) {
  return active ? (
    <Badge className="bg-ok-fg/18 text-ok-fg">
      <CircleCheck aria-hidden="true" />
      Activo
    </Badge>
  ) : (
    <Badge variant="outline">
      {inactiveLabel === "Bloqueado" ? <Lock aria-hidden="true" /> : <CircleSlash aria-hidden="true" />}
      {inactiveLabel}
    </Badge>
  );
}
