"use client";

import { useActionState, useState, type ReactNode } from "react";
import { AlertCircle, Pencil, Plus } from "lucide-react";

import { useAnnounce } from "@/components/flow/action-announcer";
import { PRIORITY_LABEL } from "@/components/flow/priority";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createWorkOrderAction,
  updateWorkOrderAction,
  type WorkOrderFormState,
} from "@/lib/work-orders/actions";
import { isoToZonedLocalInput } from "@/lib/work-orders/dates";
import type { WorkOrderOption, WorkOrderRow } from "@/lib/work-orders/queries";
import type { WorkOrderField } from "@/lib/validation/work-orders";
import { WORK_ORDER_PRIORITIES, WORK_ORDER_TYPES, WORK_ORDER_TYPE_LABEL } from "@/types/work-order";
import { AssignableHint, technicianOptionLabel, UnavailableWarning } from "./assignable-notice";
import { SELECT_CLASS, TEXTAREA_CLASS } from "./field-styles";
import { useAssignableTechnicians } from "./use-assignable-technicians";

const initialState: WorkOrderFormState = { status: "idle", message: null, fieldErrors: {}, values: {} };

type Props =
  | { order: WorkOrderRow; clients?: never; technicians?: never }
  | { order?: never; clients: WorkOrderOption[]; technicians: WorkOrderOption[] };

/*
 * Alta y edición de orden (F-OT-1) en un diálogo. En la edición no se cambia
 * cliente, estado ni técnico (eso va en «Asignar»). La validación real es la de
 * la Server Action (zod) y la BD; `required` solo ayuda en el navegador.
 * RN-09 (#64): en el alta, el selector de técnico solo ofrece los asignables en
 * la franja elegida (sin inicio, ninguno); en la edición de una orden con
 * técnico, si la franja nueva no le cabe, se avisa del motivo antes de guardar.
 */
export function WorkOrderFormDialog(props: Props) {
  const [open, setOpen] = useState(false);
  const order = props.order;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {order ? (
          <Button variant="ghost" size="sm">
            <Pencil aria-hidden="true" />
            Editar<span className="sr-only"> {order.code}</span>
          </Button>
        ) : (
          <Button>
            <Plus aria-hidden="true" />
            Nueva orden
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{order ? `Editar orden ${order.code}` : "Nueva orden"}</DialogTitle>
          <DialogDescription>
            Los campos marcados con * son obligatorios.
            {order ? null : " Sin técnico la orden queda pendiente; con técnico, asignada."}
          </DialogDescription>
        </DialogHeader>
        {/* El formulario se monta al abrir: cada apertura empieza sin errores previos. */}
        <WorkOrderForm {...props} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

type FieldProps = {
  id: string;
  label: string;
  required?: boolean;
  wide?: boolean;
  error?: string;
  children: ReactNode;
};

/* Etiqueta, control y error (el control lleva aria-invalid y aria-describedby). */
function FormField({ id, label, required, wide, error, children }: FieldProps) {
  return (
    <div className={wide ? "flex flex-col gap-2 sm:col-span-2" : "flex flex-col gap-2"}>
      <Label htmlFor={id}>
        {label}
        {required ? <span aria-hidden="true">*</span> : null}
      </Label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="flex items-start gap-1.5 text-xs text-err-fg">
          <AlertCircle aria-hidden="true" className="mt-px size-3.5 shrink-0" />
          {error}
        </p>
      ) : null}
    </div>
  );
}

function WorkOrderForm({ order, clients, technicians, onSuccess }: Props & { onSuccess: () => void }) {
  const announce = useAnnounce();
  const action = order ? updateWorkOrderAction : createWorkOrderAction;
  const [state, formAction, pending] = useActionState(
    async (prev: WorkOrderFormState, formData: FormData) => {
      const result = await action(prev, formData);
      if (result.status === "success") {
        announce(result.message ?? "");
        onSuccess();
      }
      return result;
    },
    initialState,
  );

  const idPrefix = `work-order-${order?.id ?? "new"}`;
  const idOf = (name: WorkOrderField) => `${idPrefix}-${name}`;
  const a11y = (name: WorkOrderField) => {
    const error = state.fieldErrors[name];
    return {
      id: idOf(name),
      name,
      "aria-invalid": error ? (true as const) : undefined,
      "aria-describedby": error ? `${idOf(name)}-error` : undefined,
    };
  };
  /* Lo enviado (si hubo error) o el dato de la orden. Las fechas van como hora de pared de APP_TIME_ZONE. */
  const value = (name: WorkOrderField, fallback = "") => {
    const sent = state.values[name];
    if (sent !== undefined) return sent;
    if (!order) return fallback;
    if (name === "scheduled_start" || name === "scheduled_end") return isoToZonedLocalInput(order[name]);
    return String(order[name as keyof WorkOrderRow] ?? "");
  };

  const activeClients = clients?.filter((client) => client.is_active) ?? [];
  const errors = state.fieldErrors;

  /* Franja y técnico que se están eligiendo: de ellos depende la lista de asignables (RN-09). */
  const [start, setStart] = useState(() => value("scheduled_start"));
  const [end, setEnd] = useState(() => value("scheduled_end"));
  const [technicianId, setTechnicianId] = useState(() => value("technician_id"));
  const keepsTechnician =
    order !== undefined &&
    order.technician_id !== null &&
    (order.status === "assigned" || order.status === "in_progress") &&
    (start !== isoToZonedLocalInput(order.scheduled_start) || end !== isoToZonedLocalInput(order.scheduled_end));
  const assignable = useAssignableTechnicians(
    order
      ? keepsTechnician
        ? { scheduled_start: start, scheduled_end: end, exclude_order_id: order.id, technician_id: order.technician_id ?? "" }
        : null
      : { scheduled_start: start, scheduled_end: end, exclude_order_id: "", technician_id: technicianId },
  );
  const options = assignable.data?.status === "ok" ? assignable.data.technicians : [];
  const selectedTechnician = options.some((technician) => technician.id === technicianId) ? technicianId : "";
  const unavailable = assignable.data?.status === "ok" ? assignable.data.unavailable : null;
  const unavailableName = order
    ? order.technician_name
    : technicians?.find((technician) => technician.id === technicianId)?.name;
  const technicianHintId = `${idOf("technician_id")}-hint`;
  const warningId = `${idPrefix}-shift-warning`;
  const warning =
    order && keepsTechnician && assignable.data?.status === "no-date"
      ? "La orden tiene técnico: indica el inicio planificado o no se podrá guardar."
      : unavailable
        ? `${unavailableName ? `«${unavailableName}» no está disponible: ` : ""}${unavailable}`
        : null;
  /* Con técnico (elegido o asignado) se espera a la comprobación antes de guardar. */
  const waiting = assignable.loading && (order ? keepsTechnician : technicianId !== "");

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {order ? <input type="hidden" name="id" value={order.id} /> : null}

      {state.status === "error" && state.message ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-sm border border-err-fg bg-panel px-3 py-2.5 text-sm text-err-fg"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{state.message}</span>
        </p>
      ) : null}

      {/* `key` con el valor: tras un error, React reinicia el formulario y así se rellena con lo enviado. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {order ? null : (
          <FormField id={idOf("client_id")} label="Cliente" required wide error={errors.client_id}>
            <select
              key={`client-${value("client_id")}`}
              {...a11y("client_id")}
              required
              defaultValue={value("client_id")}
              className={SELECT_CLASS}
            >
              <option value="" disabled>
                Elige un cliente activo
              </option>
              {activeClients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
            </select>
          </FormField>
        )}

        <FormField id={idOf("title")} label="Título" required wide error={errors.title}>
          <Input
            key={`title-${value("title")}`}
            {...a11y("title")}
            required
            maxLength={200}
            autoComplete="off"
            defaultValue={value("title")}
          />
        </FormField>

        <FormField id={idOf("description")} label="Descripción" wide error={errors.description}>
          <textarea
            key={`description-${value("description")}`}
            {...a11y("description")}
            maxLength={2000}
            rows={3}
            defaultValue={value("description")}
            className={TEXTAREA_CLASS}
          />
        </FormField>

        <FormField id={idOf("type")} label="Tipo" required error={errors.type}>
          <select
            key={`type-${value("type")}`}
            {...a11y("type")}
            required
            defaultValue={value("type")}
            className={SELECT_CLASS}
          >
            <option value="" disabled>
              Elige un tipo
            </option>
            {WORK_ORDER_TYPES.map((type) => (
              <option key={type} value={type}>
                {WORK_ORDER_TYPE_LABEL[type]}
              </option>
            ))}
          </select>
        </FormField>

        <FormField id={idOf("priority")} label="Prioridad" required error={errors.priority}>
          <select
            key={`priority-${value("priority", "medium")}`}
            {...a11y("priority")}
            required
            defaultValue={value("priority", "medium")}
            className={SELECT_CLASS}
          >
            {WORK_ORDER_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {PRIORITY_LABEL[priority]}
              </option>
            ))}
          </select>
        </FormField>

        {order ? null : (
          <FormField id={idOf("technician_id")} label="Técnico" wide error={errors.technician_id}>
            <select
              {...a11y("technician_id")}
              aria-describedby={
                [errors.technician_id ? `${idOf("technician_id")}-error` : null, technicianHintId, warning ? warningId : null]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              value={selectedTechnician}
              onChange={(event) => setTechnicianId(event.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">Sin técnico (pendiente)</option>
              {options.map((technician) => (
                <option key={technician.id} value={technician.id}>
                  {technicianOptionLabel(technician)}
                </option>
              ))}
            </select>
            <AssignableHint
              id={technicianHintId}
              loading={assignable.loading}
              data={assignable.data}
              noDate="Indica el inicio planificado para ver los técnicos con turno en esa franja."
            />
          </FormField>
        )}

        <FormField id={idOf("scheduled_start")} label="Inicio planificado" error={errors.scheduled_start}>
          <Input
            key={`start-${value("scheduled_start")}`}
            {...a11y("scheduled_start")}
            type="datetime-local"
            defaultValue={value("scheduled_start")}
            onChange={(event) => setStart(event.target.value)}
          />
        </FormField>

        <FormField id={idOf("scheduled_end")} label="Fin planificado" error={errors.scheduled_end}>
          <Input
            key={`end-${value("scheduled_end")}`}
            {...a11y("scheduled_end")}
            type="datetime-local"
            defaultValue={value("scheduled_end")}
            onChange={(event) => setEnd(event.target.value)}
          />
        </FormField>
      </div>

      <p className="text-xs text-muted-foreground">Las fechas se indican en hora peninsular española (Madrid).</p>
      {warning ? <UnavailableWarning id={warningId}>{warning}</UnavailableWarning> : null}

      <DialogFooter>
        <Button type="submit" disabled={pending || waiting} aria-disabled={pending || waiting || undefined}>
          {pending ? "Guardando…" : order ? "Guardar cambios" : "Crear orden"}
        </Button>
      </DialogFooter>
    </form>
  );
}
