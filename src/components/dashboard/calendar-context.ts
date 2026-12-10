"use client";

import { createContext, useContext } from "react";

/*
 * Abre el modal del calendario del panel (#41): detalle de una orden o
 * planificación de uno o varios días (fin de semana). `trigger` recibe el foco al cerrar.
 */
export type CalendarDialogApi = {
  openOrder: (id: string, trigger?: HTMLElement | null) => void;
  openDay: (dates: string[], trigger?: HTMLElement | null) => void;
};

export const CalendarDialogContext = createContext<CalendarDialogApi | null>(null);

export function useCalendarDialog(): CalendarDialogApi {
  const api = useContext(CalendarDialogContext);
  if (!api) throw new Error("useCalendarDialog: falta CalendarDialogProvider.");
  return api;
}
