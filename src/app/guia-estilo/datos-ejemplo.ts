/*
 * DATOS DE EJEMPLO. Solo para la guía de estilo (/guia-estilo).
 * No representan datos reales ni se usan en ninguna otra pantalla:
 * los datos de la aplicación vienen siempre de Supabase.
 */

import type { WorkOrderPriority, WorkOrderStatus } from "@/types/work-order";

export type EjemploOrden = {
  code: string;
  priority: WorkOrderPriority;
  status: WorkOrderStatus;
  client: string;
  title: string;
  technician: string | null;
  scheduled: string;
};

/* Urgentes primero (§6.3). */
export const ORDENES_EJEMPLO: readonly EjemploOrden[] = [
  { code: "OT-2026-0140", priority: "urgent", status: "assigned", client: "Clínica Dental Triana", title: "Avería aire acondicionado", technician: "L. Vega", scheduled: "01/12 · 11:30" },
  { code: "OT-2026-0139", priority: "high", status: "pending", client: "Hotel Puerta Real", title: "Mantenimiento ascensor B", technician: null, scheduled: "03/12 · 08:00" },
  { code: "OT-2026-0141", priority: "medium", status: "in_progress", client: "Residencial Los Olivos", title: "Revisión caldera central", technician: "M. Romero", scheduled: "01/12 · 09:00" },
  { code: "OT-2026-0137", priority: "low", status: "completed", client: "Colegio San Telmo", title: "Cambio de luminarias aula 4", technician: "A. Ruiz", scheduled: "30/11 · 16:00" },
  { code: "OT-2026-0135", priority: "medium", status: "cancelled", client: "Oficinas Nervión 12", title: "Revisión extintores planta 2", technician: "M. Romero", scheduled: "30/11 · 10:00" },
];

export type EjemploTrabajo = {
  time: string;
  technician: string | null;
  client: string;
  title: string;
  priority: WorkOrderPriority;
  done?: boolean;
};

export type EjemploDia = {
  label: string;
  today?: boolean;
  load: number;
  jobs: readonly EjemploTrabajo[];
  free?: string;
};

export const SEMANA_EJEMPLO: { title: string; days: readonly EjemploDia[] } = {
  title: "Semana del 30 nov al 4 dic",
  days: [
    {
      label: "Lun 30",
      load: 40,
      jobs: [
        { time: "10:00", technician: "MR", client: "Oficinas Nervión 12", title: "Revisión extintores · cancelada", priority: "medium", done: true },
        { time: "16:00", technician: "AR", client: "Colegio San Telmo", title: "Luminarias aula 4 · completada", priority: "low", done: true },
      ],
    },
    {
      label: "Mar 1",
      today: true,
      load: 75,
      jobs: [
        { time: "09:00", technician: "MR", client: "Residencial Los Olivos", title: "Revisión caldera central", priority: "medium" },
        { time: "11:30", technician: "LV", client: "Clínica Dental Triana", title: "Avería aire acondicionado", priority: "urgent" },
      ],
      free: "A. Ruiz libre desde las 13:00",
    },
    {
      label: "Mié 2",
      load: 45,
      jobs: [
        { time: "10:00", technician: null, client: "Gimnasio Alameda", title: "Revisión ventilación", priority: "medium" },
        { time: "12:00", technician: "AR", client: "Farmacia Macarena", title: "Cámara de frío", priority: "high" },
      ],
    },
    {
      label: "Jue 3",
      load: 20,
      jobs: [
        { time: "08:00", technician: null, client: "Hotel Puerta Real", title: "Mantenimiento ascensor B", priority: "high" },
      ],
    },
    {
      label: "Vie 4",
      load: 50,
      jobs: [
        { time: "09:30", technician: "MR", client: "Comunidad Calle Feria", title: "Portero automático", priority: "low" },
        { time: "11:00", technician: "LV", client: "Residencia Santa Ana", title: "Grupo electrógeno", priority: "high" },
      ],
    },
  ],
};

export const PENDIENTES_EJEMPLO = {
  total: 7,
  queue: [
    { priority: "high", what: "Hotel Puerta Real · Mantenimiento ascensor B", when: "03/12 08:00" },
    { priority: "medium", what: "Gimnasio Alameda · Revisión ventilación", when: "02/12 10:00" },
    { priority: "low", what: "Bar Las Columnas · Campana extractora", when: "07/12 09:00" },
  ] satisfies { priority: WorkOrderPriority; what: string; when: string }[],
};

export const EN_CURSO_EJEMPLO = {
  total: 12,
  technicians: [
    { initials: "MR", name: "M. Romero", done: 5, total: 6 },
    { initials: "LV", name: "L. Vega", done: 4, total: 7 },
    { initials: "AR", name: "A. Ruiz", done: 3, total: 5 },
  ],
};

export const COMPLETADAS_EJEMPLO = {
  total: 48,
  todayIndex: 1,
  days: [
    { short: "L", name: "lunes", value: 9 },
    { short: "M", name: "martes", value: 11 },
    { short: "X", name: "miércoles", value: 8 },
    { short: "J", name: "jueves", value: 12 },
    { short: "V", name: "viernes", value: 8 },
    { short: "S", name: "sábado", value: 0 },
    { short: "D", name: "domingo", value: 0 },
  ],
};

export const TECNICOS_EJEMPLO = [
  { value: "ar", label: "A. Ruiz — 2 órdenes ese día" },
  { value: "lv", label: "L. Vega — 4 órdenes ese día" },
];

export const CLIENTES_EJEMPLO = [
  { value: "olivos", label: "Residencial Los Olivos" },
  { value: "puerta-real", label: "Hotel Puerta Real" },
];
