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
import { isoToLocalInput, localInputToIso } from "@/lib/work-orders/dates";
import type { WorkOrderOption, WorkOrderRow } from "@/lib/work-orders/queries";
import type { WorkOrderField } from "@/lib/validation/work-orders";
import { WORK_ORDER_PRIORITIES } from "@/types/work-order";
import { SELECT_CLASS, TEXTAREA_CLASS } from "./field-styles";

const initialState: WorkOrderFormState = { status: "idle", message: null, fieldErrors: {}, values: {} };

type Props =
  | { order: WorkOrderRow; clients?: never; technicians?: never }
  | { order?: never; clients: WorkOrderOption[]; technicians: WorkOrderOption[] };

/*
 * Alta y edición de orden (F-OT-1) en un diálogo. En la edición no se cambia
 * cliente, estado ni técnico (eso va en «Asignar»). La validación real es la de
 * la Server Action (zod) y la BD; `required` solo ayuda en el navegador.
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

function WorkOrderForm({ order, clients, technicians, onSuccess }: Props & { onSuccess: () => void }) {
  const announce = useAnnounce();
  const action = order ? updateWorkOrderAction : createWorkOrderAction;
  const [state, formAction, pending] = useActionState(
    async (prev: WorkOrderFormState, formData: FormData) => {
      /* datetime-local va en la hora del navegador: se envía en ISO con zona. */
      for (const name of ["scheduled_start", "scheduled_end"] as const) {
        const raw = formData.get(name);
        formData.set(name, localInputToIso(typeof raw === "string" ? raw : ""));
      }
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
  const value = (field: WorkOrderField, fallback = "") =>
    state.values[field] ?? (order ? String(order[field as keyof WorkOrderRow] ?? "") : fallback);

  /* Etiqueta, control y error accesibles (aria-invalid + aria-describedby). */
  const field = (name: WorkOrderField, label: string, required: boolean, wide: boolean, render: (a11y: {
    id: string;
    name: WorkOrderField;
    "aria-invalid"?: true;
    "aria-describedby"?: string;
  }) => ReactNode) => {
    const id = `${idPrefix}-${name}`;
    const error = state.fieldErrors[name];
    const errorId = error ? `${id}-error` : undefined;
    return (
      <div className={wide ? "flex flex-col gap-2 sm:col-span-2" : "flex flex-col gap-2"}>
        <Label htmlFor={id}>
          {label}
          {required ? <span aria-hidden="true">*</span> : null}
        </Label>
        {render({ id, name, "aria-invalid": error ? true : undefined, "aria-describedby": errorId })}
        {error ? (
          <p id={errorId} className="flex items-start gap-1.5 text-xs text-err-fg">
            <AlertCircle aria-hidden="true" className="mt-px size-3.5 shrink-0" />
            {error}
          </p>
        ) : null}
      </div>
    );
  };

  const activeClients = clients?.filter((client) => client.is_active) ?? [];
  const activeTechnicians = technicians?.filter((technician) => technician.is_active) ?? [];
  const start = isoToLocalInput(value("scheduled_start"));
  const end = isoToLocalInput(value("scheduled_end"));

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

      <div className="grid gap-4 sm:grid-cols-2">
        {order
          ? null
          : field("client_id", "Cliente", true, true, (a11y) => (
              <select
                {...a11y}
                required
                defaultValue={value("client_id")}
                key={`client-${value("client_id")}`}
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
            ))}

        {field("title", "Título", true, true, (a11y) => (
          <Input
            {...a11y}
            required
            maxLength={200}
            autoComplete="off"
            defaultValue={value("title")}
            key={`title-${value("title")}`}
          />
        ))}

        {field("description", "Descripción", false, true, (a11y) => (
          <textarea
            {...a11y}
            maxLength={2000}
            rows={3}
            defaultValue={value("description")}
            key={`description-${value("description")}`}
            className={TEXTAREA_CLASS}
          />
        ))}

        {field("priority", "Prioridad", true, false, (a11y) => (
          <select
            {...a11y}
            required
            defaultValue={value("priority", "medium")}
            key={`priority-${value("priority", "medium")}`}
            className={SELECT_CLASS}
          >
            {WORK_ORDER_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {PRIORITY_LABEL[priority]}
              </option>
            ))}
          </select>
        ))}

        {order
          ? null
          : field("technician_id", "Técnico", false, false, (a11y) => (
              <select
                {...a11y}
                defaultValue={value("technician_id")}
                key={`technician-${value("technician_id")}`}
                className={SELECT_CLASS}
              >
                <option value="">Sin técnico (pendiente)</option>
                {activeTechnicians.map((technician) => (
                  <option key={technician.id} value={technician.id}>
                    {technician.name}
                  </option>
                ))}
              </select>
            ))}

        {field("scheduled_start", "Inicio planificado", false, false, (a11y) => (
          <Input {...a11y} type="datetime-local" defaultValue={start} key={`start-${start}`} />
        ))}

        {field("scheduled_end", "Fin planificado", false, false, (a11y) => (
          <Input {...a11y} type="datetime-local" defaultValue={end} key={`end-${end}`} />
        ))}
      </div>

      <DialogFooter>
        <Button type="submit" disabled={pending} aria-disabled={pending || undefined}>
          {pending ? "Guardando…" : order ? "Guardar cambios" : "Crear orden"}
        </Button>
      </DialogFooter>
    </form>
  );
}
