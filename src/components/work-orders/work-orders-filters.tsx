import Link from "next/link";
import { Search } from "lucide-react";

import { PRIORITY_LABEL } from "@/components/flow/priority";
import { STATUS_LABEL } from "@/components/flow/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { WorkOrderOptions } from "@/lib/work-orders/queries";
import type { WorkOrderFilters } from "@/lib/validation/work-orders";
import { WORK_ORDER_PRIORITIES, WORK_ORDER_STATUSES } from "@/types/work-order";
import { SELECT_CLASS } from "./field-styles";

/*
 * Filtros de órdenes (F-OT-3) como formulario GET: se pueden compartir y
 * funcionan sin JavaScript. Las fechas filtran por inicio planificado.
 */
export function WorkOrdersFilters({
  filters,
  options,
}: {
  filters: WorkOrderFilters;
  options: WorkOrderOptions;
}) {
  return (
    <form
      method="get"
      action="/work-orders"
      role="search"
      aria-label="Filtrar órdenes"
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      <div className="flex flex-col gap-2 sm:col-span-2">
        <Label htmlFor="work-orders-q">Buscar</Label>
        <Input
          id="work-orders-q"
          name="q"
          type="search"
          defaultValue={filters.q}
          placeholder="Código o título"
          maxLength={100}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="work-orders-status">Estado</Label>
        <select id="work-orders-status" name="status" defaultValue={filters.status} className={SELECT_CLASS}>
          <option value="all">Todos</option>
          {WORK_ORDER_STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABEL[status]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="work-orders-priority">Prioridad</Label>
        <select
          id="work-orders-priority"
          name="priority"
          defaultValue={filters.priority}
          className={SELECT_CLASS}
        >
          <option value="all">Todas</option>
          {WORK_ORDER_PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {PRIORITY_LABEL[priority]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="work-orders-client">Cliente</Label>
        <select id="work-orders-client" name="client" defaultValue={filters.client} className={SELECT_CLASS}>
          <option value="all">Todos</option>
          {options.clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.is_active ? client.name : `${client.name} (inactivo)`}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="work-orders-technician">Técnico</Label>
        <select
          id="work-orders-technician"
          name="technician"
          defaultValue={filters.technician}
          className={SELECT_CLASS}
        >
          <option value="all">Todos</option>
          <option value="none">Sin técnico</option>
          {options.technicians.map((technician) => (
            <option key={technician.id} value={technician.id}>
              {technician.is_active ? technician.name : `${technician.name} (inactivo)`}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="work-orders-from">Inicio desde</Label>
        <Input id="work-orders-from" name="from" type="date" defaultValue={filters.from} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="work-orders-to">Inicio hasta</Label>
        <Input id="work-orders-to" name="to" type="date" defaultValue={filters.to} />
      </div>
      <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-4">
        <Button type="submit" variant="outline">
          <Search aria-hidden="true" />
          Filtrar
        </Button>
        <Button asChild variant="ghost">
          <Link href="/work-orders">Quitar filtros</Link>
        </Button>
      </div>
    </form>
  );
}
