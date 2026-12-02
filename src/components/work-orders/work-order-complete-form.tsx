"use client";

import { useActionState } from "react";
import { AlertCircle, Check } from "lucide-react";

import { useAnnounce } from "@/components/flow/action-announcer";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { completeWorkOrderAction, type CompleteWorkOrderState } from "@/lib/work-orders/actions";
import { TEXTAREA_CLASS } from "./field-styles";

const initialState: CompleteWorkOrderState = {
  status: "idle",
  message: null,
  fieldError: null,
  notes: "",
};

/*
 * Completar (F-OT-5, RN-02): notas de resolución obligatorias. Formulario en la
 * página (no en diálogo) para escribir cómodo en el móvil. `required` es solo
 * UX: la acción y el CHECK de la BD lo vuelven a exigir.
 */
export function WorkOrderCompleteForm({ orderId }: { orderId: string }) {
  const announce = useAnnounce();
  const [state, formAction, pending] = useActionState(
    async (prev: CompleteWorkOrderState, formData: FormData) => {
      const result = await completeWorkOrderAction(prev, formData);
      if (result.status === "success") announce(result.message ?? "");
      return result;
    },
    initialState,
  );
  const errorId = "resolution-notes-error";

  return (
    <form action={formAction} className="flex flex-col gap-4" aria-label="Completar orden">
      <input type="hidden" name="id" value={orderId} />
      {state.status === "error" && state.message && !state.fieldError ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-sm border border-err-fg bg-panel px-3 py-2.5 text-sm text-err-fg"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{state.message}</span>
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor="resolution_notes">Notas de resolución</Label>
        <textarea
          id="resolution_notes"
          name="resolution_notes"
          required
          maxLength={2000}
          rows={5}
          /* La clave reinicia el valor por defecto con lo enviado tras cada intento. */
          key={state.notes}
          defaultValue={state.notes}
          placeholder="Qué se ha hecho y cómo queda el equipo"
          aria-invalid={state.fieldError ? true : undefined}
          aria-describedby={state.fieldError ? errorId : undefined}
          className={`${TEXTAREA_CLASS} text-base sm:text-sm`}
        />
        {state.fieldError ? (
          <p id={errorId} role="alert" className="text-sm text-err-fg">
            {state.fieldError}
          </p>
        ) : null}
      </div>
      <Button
        type="submit"
        size="lg"
        className="h-12 w-full text-base sm:w-auto sm:self-start"
        disabled={pending}
        aria-disabled={pending || undefined}
      >
        <Check aria-hidden="true" />
        {pending ? "Completando…" : "Completar orden"}
      </Button>
    </form>
  );
}
