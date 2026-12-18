import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { ActiveBadge } from "@/components/flow/compact-list";
import { ShiftExceptions } from "@/components/technicians/shift-exceptions";
import { WeekShiftEditor } from "@/components/technicians/week-shift-editor";
import { requireRole } from "@/lib/auth/session";
import { getTechnicianShifts } from "@/lib/shifts/queries";
import { startOfWeekKey, zonedTodayKey } from "@/lib/work-orders/dates";

type Props = { params: Promise<{ id: string }> };

/* Guard antes de leer; id no válido o inexistente → 404 sin datos (RN-05). */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireRole("admin");
  const data = await getTechnicianShifts((await params).id, startOfWeekKey(zonedTodayKey()));
  if (!data) notFound();
  return { title: `Turnos de ${data.technician.full_name}` };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/*
 * Ficha de turnos del técnico (F-TEC-3/4, RN-09): semana tipo y excepciones
 * desde el lunes de la semana actual. Página propia (no el modal de la lista)
 * porque el editor de 7 días y la lista de excepciones con su alta no caben
 * con comodidad en un modal, y así la ficha tiene dirección enlazable.
 */
export default async function TechnicianShiftsPage({ params }: Props) {
  await requireRole("admin");
  const today = zonedTodayKey();
  const data = await getTechnicianShifts((await params).id, startOfWeekKey(today));
  if (!data) notFound();
  const { technician, week, exceptions } = data;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/technicians"
        className="inline-flex min-h-11 items-center gap-2 self-start text-sm text-struct hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Técnicos
      </Link>

      <header className="flex flex-col gap-2">
        <p className="text-sm text-text-strong">{technician.specialty ?? "Sin especialidad"}</p>
        <h1 className="text-2xl font-semibold text-text-strong">Turnos de {technician.full_name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <ActiveBadge active={technician.is_active} />
        </div>
      </header>

      <ActionAnnouncer>
        {/* Columnas por el ancho del contenido en rem (@container): también con el texto ampliado. */}
        <div className="@container">
        <div className="grid grid-cols-1 items-start gap-4 @min-[44rem]:grid-cols-2">
          <WeekShiftEditor technicianId={technician.id} week={week} />
          <ShiftExceptions technicianId={technician.id} week={week} exceptions={exceptions} today={today} />
        </div>
        </div>
      </ActionAnnouncer>
    </div>
  );
}
