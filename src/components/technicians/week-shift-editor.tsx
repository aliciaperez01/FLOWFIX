"use client";

import { useActionState, useState } from "react";
import { AlertCircle } from "lucide-react";

import { useAnnounce } from "@/components/flow/action-announcer";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SELECT_CLASS } from "@/components/work-orders/field-styles";
import { setTechnicianWeekAction, type ShiftActionState } from "@/lib/shifts/actions";
import {
  MAX_SHIFT_DAYS,
  MIN_REST_DAYS,
  SHIFT_KINDS,
  WEEKDAYS,
  WEEKDAY_LABEL,
  shiftText,
  weekError,
  type ShiftKind,
  type Weekday,
  type WeekShift,
} from "@/lib/shifts/shifts";

const initialState: ShiftActionState = { status: "idle", message: null };
const SECTION_CLASS = "flex flex-col gap-3 rounded-md border border-line bg-panel p-[min(1rem,5vw)]";

type Draft = Record<Weekday, ShiftKind | "">;

function toDraft(week: readonly WeekShift[]): Draft {
  const draft = Object.fromEntries(WEEKDAYS.map((day) => [day, ""])) as Draft;
  for (const item of week) draft[item.weekday] = item.shift;
  return draft;
}

/*
 * Semana tipo (F-TEC-3): un selector por día (Mañana / Tarde / Libre). Cuenta
 * en vivo los días con turno y avisa si pasa de 5 (RN-09) antes de enviar; el
 * servidor y la BD lo vuelven a comprobar.
 */
export function WeekShiftEditor({ technicianId, week }: { technicianId: string; week: WeekShift[] }) {
  const announce = useAnnounce();
  const [draft, setDraft] = useState<Draft>(() => toDraft(week));
  const [state, formAction, pending] = useActionState(
    async (prev: ShiftActionState, formData: FormData) => {
      const result = await setTechnicianWeekAction(prev, formData);
      if (result.status === "success") announce(result.message ?? "");
      return result;
    },
    initialState,
  );

  const current: WeekShift[] = WEEKDAYS.flatMap((weekday) =>
    draft[weekday] ? [{ weekday, shift: draft[weekday] as ShiftKind }] : [],
  );
  const workDays = current.length;
  const invalid = weekError(current);
  const headingId = "week-shift-heading";
  const countId = "week-shift-count";

  return (
    <section aria-labelledby={headingId} className={SECTION_CLASS}>
      <h2 id={headingId} className="text-base font-semibold text-text-strong">
        Semana tipo
      </h2>
      <p className="text-sm text-muted-foreground">
        Mañana 07:00–15:00 · Tarde 14:00–22:00 (hora de Madrid). Como máximo {MAX_SHIFT_DAYS} días con turno:
        al menos {MIN_REST_DAYS} libres.
      </p>

      <form action={formAction} className="flex flex-col gap-4">
        <input type="hidden" name="technician_id" value={technicianId} />

        {state.status === "error" && state.message ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-sm border border-err-fg bg-panel px-3 py-2.5 text-sm text-err-fg"
          >
            <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{state.message}</span>
          </p>
        ) : null}

        <ul className="@container flex flex-col divide-y divide-line">
          {WEEKDAYS.map((weekday) => {
            const id = `week-day-${weekday}`;
            return (
              <li key={weekday} className="grid grid-cols-1 @min-[15.75rem]:grid-cols-[minmax(0,7rem)_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 py-2">
                <Label htmlFor={id}>{WEEKDAY_LABEL[weekday]}</Label>
                <select
                  id={id}
                  name={`day-${weekday}`}
                  value={draft[weekday]}
                  onChange={(event) =>
                    setDraft((prev) => ({ ...prev, [weekday]: event.target.value as ShiftKind | "" }))
                  }
                  aria-describedby={countId}
                  className={SELECT_CLASS}
                >
                  <option value="">Libre</option>
                  {SHIFT_KINDS.map((shift) => (
                    <option key={shift} value={shift}>
                      {shiftText(shift)}
                    </option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>

        <p id={countId} className={invalid ? "flex items-start gap-1.5 text-sm text-err-fg" : "text-sm text-text"}>
          {invalid ? <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> : null}
          <span>
            {workDays} {workDays === 1 ? "día" : "días"} con turno · {7 - workDays}{" "}
            {7 - workDays === 1 ? "libre" : "libres"}
            {invalid ? `. ${invalid}` : ""}
          </span>
        </p>

        <div className="flex justify-end">
          <Button type="submit" disabled={pending || invalid !== null} aria-disabled={pending || undefined}>
            {pending ? "Guardando…" : "Guardar semana"}
          </Button>
        </div>
      </form>
    </section>
  );
}
