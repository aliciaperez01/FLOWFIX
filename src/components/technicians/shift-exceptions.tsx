"use client";

import { useActionState, useState } from "react";
import { AlertCircle, Trash2 } from "lucide-react";

import { useAnnounce } from "@/components/flow/action-announcer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SELECT_CLASS } from "@/components/work-orders/field-styles";
import { addShiftExceptionAction, removeShiftExceptionAction, type ShiftActionState } from "@/lib/shifts/actions";
import type { ShiftExceptionRow } from "@/lib/shifts/queries";
import {
  SHIFT_EXCEPTION_KINDS,
  SHIFT_EXCEPTION_LABEL,
  SHIFT_KINDS,
  extraError,
  shiftText,
  type ShiftExceptionKind,
  type WeekShift,
} from "@/lib/shifts/shifts";
import { formatDayLong } from "@/lib/work-orders/dates";

const initialState: ShiftActionState = { status: "idle", message: null };
const SECTION_CLASS = "flex flex-col gap-3 rounded-md border border-line bg-panel p-[min(1rem,5vw)]";

function ErrorAlert({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-sm border border-err-fg bg-panel px-3 py-2.5 text-sm text-err-fg"
    >
      <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{message}</span>
    </p>
  );
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  return message ? (
    <p id={id} className="flex items-start gap-1.5 text-xs text-err-fg">
      <AlertCircle aria-hidden="true" className="mt-px size-3.5 shrink-0" />
      {message}
    </p>
  ) : null;
}

/*
 * Excepciones por fecha (F-TEC-4): lista desde esta semana con su baja y alta
 * de «Libre» (con motivo) o «Turno extra» (en un día libre, sin dejar menos de
 * 2 libres esa semana: aviso previo aquí; la BD lo impone).
 */
export function ShiftExceptions({
  technicianId,
  week,
  exceptions,
  today,
}: {
  technicianId: string;
  week: WeekShift[];
  exceptions: ShiftExceptionRow[];
  today: string;
}) {
  const headingId = "shift-exceptions-heading";

  return (
    <section aria-labelledby={headingId} className={SECTION_CLASS}>
      <h2 id={headingId} className="text-base font-semibold text-text-strong">
        Excepciones
      </h2>
      <p className="text-sm text-muted-foreground">
        Días libres (vacaciones, baja, permiso) o turnos extra en un día libre. Se muestran desde esta semana.
      </p>

      {exceptions.length === 0 ? (
        <p className="text-sm text-text">No hay excepciones.</p>
      ) : (
        <ul aria-label="Excepciones de turno" className="flex flex-col divide-y divide-line">
          {exceptions.map((item) => (
            <ExceptionItem key={item.id} item={item} />
          ))}
        </ul>
      )}

      <AddExceptionForm technicianId={technicianId} week={week} exceptions={exceptions} today={today} />
    </section>
  );
}

function ExceptionItem({ item }: { item: ShiftExceptionRow }) {
  const announce = useAnnounce();
  const [state, formAction, pending] = useActionState(
    async (prev: ShiftActionState, formData: FormData) => {
      const result = await removeShiftExceptionAction(prev, formData);
      if (result.status === "success") announce(result.message ?? "");
      return result;
    },
    initialState,
  );
  const day = formatDayLong(item.date);
  const detail = item.kind === "extra" && item.shift ? shiftText(item.shift) : item.reason;

  return (
    <li className="flex flex-col gap-2 py-2">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-text-strong">
            <span className="capitalize">{day}</span> · {SHIFT_EXCEPTION_LABEL[item.kind]}
          </p>
          {detail ? <p className="truncate text-xs text-muted-foreground">{detail}</p> : null}
        </div>
        <form action={formAction}>
          <input type="hidden" name="id" value={item.id} />
          <Button type="submit" variant="outline" size="sm" disabled={pending} aria-disabled={pending || undefined}>
            <Trash2 aria-hidden="true" />
            {pending ? "Quitando…" : "Quitar"}
            <span className="sr-only">
              {" "}
              {SHIFT_EXCEPTION_LABEL[item.kind]} del {day}
            </span>
          </Button>
        </form>
      </div>
      {state.status === "error" && state.message ? <ErrorAlert message={state.message} /> : null}
    </li>
  );
}

function AddExceptionForm({
  technicianId,
  week,
  exceptions,
  today,
}: {
  technicianId: string;
  week: WeekShift[];
  exceptions: ShiftExceptionRow[];
  today: string;
}) {
  const announce = useAnnounce();
  const [kind, setKind] = useState<ShiftExceptionKind>("off");
  const [date, setDate] = useState(today);
  const [reason, setReason] = useState("");
  const [formKey, setFormKey] = useState(0);
  const [state, formAction, pending] = useActionState(
    async (prev: ShiftActionState, formData: FormData) => {
      const result = await addShiftExceptionAction(prev, formData);
      if (result.status === "success") {
        announce(result.message ?? "");
        setKind("off");
        setDate(today);
        setReason("");
        setFormKey((key) => key + 1);
      }
      return result;
    },
    initialState,
  );
  const errors = state.fieldErrors ?? {};
  const precheck = kind === "extra" && date ? extraError(date, week, exceptions) : null;
  const prefix = "shift-exception";
  const a11y = (field: "date" | "kind" | "shift" | "reason") => ({
    id: `${prefix}-${field}`,
    name: field,
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? `${prefix}-${field}-error` : undefined,
  });

  return (
    <form key={formKey} action={formAction} className="flex flex-col gap-4 border-t border-line pt-4">
      <h3 className="text-sm font-semibold text-text-strong">Añadir excepción</h3>
      <input type="hidden" name="technician_id" value={technicianId} />

      {state.status === "error" && state.message ? <ErrorAlert message={state.message} /> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor={`${prefix}-date`}>
            Fecha<span aria-hidden="true">*</span>
          </Label>
          <Input
            {...a11y("date")}
            type="date"
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
          <FieldError id={`${prefix}-date-error`} message={errors.date} />
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor={`${prefix}-kind`}>
            Tipo<span aria-hidden="true">*</span>
          </Label>
          <select
            {...a11y("kind")}
            required
            value={kind}
            onChange={(event) => setKind(event.target.value as ShiftExceptionKind)}
            className={SELECT_CLASS}
          >
            {SHIFT_EXCEPTION_KINDS.map((value) => (
              <option key={value} value={value}>
                {SHIFT_EXCEPTION_LABEL[value]}
              </option>
            ))}
          </select>
          <FieldError id={`${prefix}-kind-error`} message={errors.kind} />
        </div>

        {kind === "extra" ? (
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor={`${prefix}-shift`}>
              Turno<span aria-hidden="true">*</span>
            </Label>
            <select {...a11y("shift")} required defaultValue="" className={SELECT_CLASS}>
              <option value="" disabled>
                Elige un turno
              </option>
              {SHIFT_KINDS.map((shift) => (
                <option key={shift} value={shift}>
                  {shiftText(shift)}
                </option>
              ))}
            </select>
            <FieldError id={`${prefix}-shift-error`} message={errors.shift} />
          </div>
        ) : (
          <input type="hidden" name="shift" value="" />
        )}

        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor={`${prefix}-reason`}>
            Motivo{kind === "off" ? <span aria-hidden="true">*</span> : " (opcional)"}
          </Label>
          <Input
            {...a11y("reason")}
            required={kind === "off"}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={kind === "off" ? "Vacaciones, baja, permiso…" : undefined}
          />
          <FieldError id={`${prefix}-reason-error`} message={errors.reason} />
        </div>
      </div>

      {precheck ? (
        <p className="flex items-start gap-1.5 text-sm text-err-fg">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {precheck}
        </p>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" disabled={pending || precheck !== null} aria-disabled={pending || undefined}>
          {pending ? "Guardando…" : "Añadir excepción"}
        </Button>
      </div>
    </form>
  );
}
