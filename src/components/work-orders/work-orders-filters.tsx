import {
  FilterBar,
  formatFilterDay,
  FilterDate,
  FilterField,
  FilterSearch,
  FilterSelect,
  type ActiveFilter,
} from "@/components/flow/filters";
import { PRIORITY_LABEL } from "@/components/flow/priority";
import { STATUS_LABEL } from "@/components/flow/status-badge";
import type { WorkOrderOptions } from "@/lib/work-orders/queries";
import type { WorkOrderFilters } from "@/lib/validation/work-orders";
import { WORK_ORDER_PRIORITIES, WORK_ORDER_STATUSES } from "@/types/work-order";

/*
 * Filtros de órdenes (F-OT-3) como formulario GET: se pueden compartir y
 * funcionan sin JavaScript. Las fechas filtran por inicio planificado.
 *
 * Columnas según el ancho del formulario en rem (@container), no del viewport,
 * para que los campos bajen de línea con el texto ampliado (WCAG 1.4.4):
 * 1 → 2 (24rem) → 4 (38rem) → una sola fila (60rem, escritorio; #48).
 */
export function WorkOrdersFilters({
  filters,
  options,
}: {
  filters: WorkOrderFilters;
  options: WorkOrderOptions;
}) {
  const active: ActiveFilter[] = [];
  if (filters.q) active.push({ key: "q", label: "Texto", value: `«${filters.q}»`, param: filters.q });
  if (filters.status !== "all") {
    active.push({ key: "status", label: "Estado", value: STATUS_LABEL[filters.status], param: filters.status });
  }
  if (filters.priority !== "all") {
    active.push({ key: "priority", label: "Prioridad", value: PRIORITY_LABEL[filters.priority], param: filters.priority });
  }
  if (filters.client !== "all") {
    const client = options.clients.find((option) => option.id === filters.client);
    active.push({ key: "client", label: "Cliente", value: client?.name ?? "Desconocido", param: filters.client });
  }
  if (filters.technician !== "all") {
    const technician = options.technicians.find((option) => option.id === filters.technician);
    const value = filters.technician === "none" ? "Sin técnico" : (technician?.name ?? "Desconocido");
    active.push({ key: "technician", label: "Técnico", value, param: filters.technician });
  }
  if (filters.from) active.push({ key: "from", label: "Inicio desde", value: formatFilterDay(filters.from), param: filters.from });
  if (filters.to) active.push({ key: "to", label: "Inicio hasta", value: formatFilterDay(filters.to), param: filters.to });

  return (
    <div className="@container">
      <FilterBar
        action="/work-orders"
        label="Filtrar órdenes"
        submitLabel="Filtrar"
        active={active}
        fieldsClassName="grid gap-2.5 @min-[24rem]:grid-cols-2 @min-[38rem]:grid-cols-4 @min-[60rem]:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))_repeat(2,8.75rem)_auto]"
        submitClassName="justify-self-end @min-[24rem]:col-span-2 @min-[38rem]:col-span-4 @min-[60rem]:col-span-1"
        collapsible
      >
        <FilterField id="work-orders-q" label="Buscar" className="@min-[24rem]:col-span-2 @min-[60rem]:col-span-1">
          <FilterSearch id="work-orders-q" defaultValue={filters.q} placeholder="Código o título" />
        </FilterField>
        <FilterField id="work-orders-status" label="Estado">
          <FilterSelect id="work-orders-status" name="status" defaultValue={filters.status}>
            <option value="all">Todos</option>
            {WORK_ORDER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABEL[status]}
              </option>
            ))}
          </FilterSelect>
        </FilterField>
        <FilterField id="work-orders-priority" label="Prioridad">
          <FilterSelect id="work-orders-priority" name="priority" defaultValue={filters.priority}>
            <option value="all">Todas</option>
            {WORK_ORDER_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {PRIORITY_LABEL[priority]}
              </option>
            ))}
          </FilterSelect>
        </FilterField>
        <FilterField id="work-orders-client" label="Cliente">
          <FilterSelect id="work-orders-client" name="client" defaultValue={filters.client}>
            <option value="all">Todos</option>
            {options.clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.is_active ? client.name : `${client.name} (inactivo)`}
              </option>
            ))}
          </FilterSelect>
        </FilterField>
        <FilterField id="work-orders-technician" label="Técnico">
          <FilterSelect id="work-orders-technician" name="technician" defaultValue={filters.technician}>
            <option value="all">Todos</option>
            <option value="none">Sin técnico</option>
            {options.technicians.map((technician) => (
              <option key={technician.id} value={technician.id}>
                {technician.is_active ? technician.name : `${technician.name} (inactivo)`}
              </option>
            ))}
          </FilterSelect>
        </FilterField>
        <FilterField id="work-orders-from" label="Inicio desde">
          <FilterDate id="work-orders-from" name="from" defaultValue={filters.from} />
        </FilterField>
        <FilterField id="work-orders-to" label="Inicio hasta">
          <FilterDate id="work-orders-to" name="to" defaultValue={filters.to} />
        </FilterField>
      </FilterBar>
    </div>
  );
}
