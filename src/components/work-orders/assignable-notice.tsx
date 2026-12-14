import { AlertCircle } from "lucide-react";

import type { AssignableResult, AssignableTechnician } from "@/lib/work-orders/assignable";

/* «Ana López · 12 h esa semana»: horas que ya tiene en la semana del inicio (RN-09). */
export function technicianOptionLabel(technician: AssignableTechnician): string {
  const hours = String(technician.weekHours).replace(".", ",");
  return `${technician.name} · ${hours} h esa semana`;
}

/*
 * Texto de ayuda del selector de técnico (F-OT-2, RN-09, #64): sin fecha no se
 * ofrece ninguno; mientras se consulta; ninguno disponible; o qué se muestra.
 * Va enlazado al control con aria-describedby y se anuncia al cambiar.
 */
export function AssignableHint({
  id,
  loading,
  data,
  noDate,
}: {
  id: string;
  loading: boolean;
  data: AssignableResult | null;
  noDate: string;
}) {
  let text: string;
  if (data?.status === "no-date" || (!loading && data === null)) text = noDate;
  else if (loading || data === null) text = "Buscando técnicos con turno en esa franja…";
  else if (data.status === "error") text = data.message;
  else if (data.technicians.length === 0) text = "Ningún técnico tiene turno disponible en esa franja.";
  else text = "Solo aparecen los técnicos con turno que cubre la franja, sin pasar de 40 h a la semana y con 2 días libres.";

  return (
    <p id={id} aria-live="polite" className="text-xs text-muted-foreground">
      {text}
    </p>
  );
}

/* Aviso de que el técnico elegido o asignado no es asignable en la franja, con el motivo. */
export function UnavailableWarning({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="flex items-start gap-1.5 text-xs text-err-fg">
      <AlertCircle aria-hidden="true" className="mt-px size-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
