"use client";

import { useActionState, useState } from "react";
import { Pencil, Plus } from "lucide-react";

import { useAnnounce } from "@/components/flow/action-announcer";
import { TEXTAREA_CLASS } from "@/components/work-orders/field-styles";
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
import { saveServiceAction, type ServiceFormState } from "@/lib/billing/actions";
import { centsToEurosInput, decimalToInput } from "@/lib/billing/money";
import type { ServiceRow } from "@/lib/billing/queries";
import type { ServiceField } from "@/lib/billing/validation";
import { FormAlert, FormField, fieldA11y } from "./form-field";

const initialState: ServiceFormState = { status: "idle", message: null, fieldErrors: {}, values: {} };

/*
 * Alta y edición de servicio (F-SRV-1). Precio en euros con 2 decimales en la
 * interfaz; la Server Action lo pasa a céntimos. Cambiar el precio no altera
 * presupuestos ni órdenes existentes (RN-08).
 */
export function ServiceFormDialog({ service }: { service?: ServiceRow }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {service ? (
          <Button variant="ghost" size="sm">
            <Pencil aria-hidden="true" />
            Editar<span className="sr-only"> {service.name}</span>
          </Button>
        ) : (
          <Button>
            <Plus aria-hidden="true" />
            Nuevo servicio
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{service ? "Editar servicio" : "Nuevo servicio"}</DialogTitle>
          <DialogDescription>
            Los campos marcados con * son obligatorios.
            {service ? " El cambio no afecta a presupuestos ni órdenes ya creados." : null}
          </DialogDescription>
        </DialogHeader>
        <ServiceForm service={service} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ServiceForm({ service, onSuccess }: { service?: ServiceRow; onSuccess: () => void }) {
  const announce = useAnnounce();
  const [state, formAction, pending] = useActionState(
    async (prev: ServiceFormState, formData: FormData) => {
      const result = await saveServiceAction(prev, formData);
      if (result.status === "success") {
        announce(result.message ?? "");
        onSuccess();
      }
      return result;
    },
    initialState,
  );

  const prefix = `service-${service?.id ?? "new"}`;
  const idOf = (name: ServiceField) => `${prefix}-${name}`;
  const initial: Record<ServiceField, string> = {
    name: service?.name ?? "",
    description: service?.description ?? "",
    price: service ? centsToEurosInput(service.unit_price_cents) : "",
    vat_rate: service ? decimalToInput(service.vat_rate) : "21",
  };
  const value = (name: ServiceField) => state.values[name] ?? initial[name];
  const errors = state.fieldErrors;

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {service ? <input type="hidden" name="id" value={service.id} /> : null}
      <FormAlert message={state.status === "error" ? state.message : null} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField id={idOf("name")} label="Nombre" required wide error={errors.name}>
          <Input
            key={`name-${value("name")}`}
            {...fieldA11y(idOf("name"), errors.name)}
            name="name"
            required
            maxLength={200}
            defaultValue={value("name")}
          />
        </FormField>
        <FormField id={idOf("description")} label="Descripción" wide error={errors.description}>
          <textarea
            key={`description-${value("description")}`}
            {...fieldA11y(idOf("description"), errors.description)}
            name="description"
            maxLength={1000}
            className={TEXTAREA_CLASS}
            defaultValue={value("description")}
          />
        </FormField>
        <FormField
          id={idOf("price")}
          label="Precio sin IVA (€)"
          required
          hint="Con hasta 2 decimales, p. ej. 45,50."
          error={errors.price}
        >
          <Input
            key={`price-${value("price")}`}
            {...fieldA11y(idOf("price"), errors.price, "hint")}
            name="price"
            required
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            defaultValue={value("price")}
          />
        </FormField>
        <FormField id={idOf("vat_rate")} label="IVA (%)" required hint="21 por defecto." error={errors.vat_rate}>
          <Input
            key={`vat-${value("vat_rate")}`}
            {...fieldA11y(idOf("vat_rate"), errors.vat_rate, "hint")}
            name="vat_rate"
            required
            inputMode="decimal"
            autoComplete="off"
            className="tabular-nums"
            defaultValue={value("vat_rate")}
          />
        </FormField>
      </div>

      <DialogFooter>
        <Button type="submit" disabled={pending} aria-disabled={pending || undefined}>
          {pending ? "Guardando…" : service ? "Guardar cambios" : "Crear servicio"}
        </Button>
      </DialogFooter>
    </form>
  );
}
