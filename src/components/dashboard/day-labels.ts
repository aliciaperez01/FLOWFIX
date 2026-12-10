import { formatDayLong, type WeekColumn } from "@/lib/work-orders/dates";
import type { BoardOrder } from "./order-card";

/* Tipos y textos de un día, sin "use client": los usan también los componentes de servidor (#41). */

export type BoardDay = WeekColumn<BoardOrder>;

/* Órdenes visibles por día en las columnas de la Semana; el resto, en el modal del día. */
export const DAY_VISIBLE = 4;

export const countLabel = (n: number) => (n === 1 ? "1 orden" : `${n} órdenes`);
export const dayLabel = (day: BoardDay) =>
  `${formatDayLong(day.date)}${day.isToday ? " (hoy)" : ""}: ${countLabel(day.items.length)}`;
