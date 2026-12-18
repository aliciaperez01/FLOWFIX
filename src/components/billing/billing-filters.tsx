import { FilterBar, FilterField, FilterSelect, type ActiveFilter } from "@/components/flow/filters";
import type { BillingClientOption } from "@/lib/billing/queries";
import { QUOTE_STATUSES, QUOTE_STATUS_LABEL, type ServiceStatusFilter } from "@/lib/billing/constants";
import type { QuoteFilters } from "@/lib/billing/validation";

const SERVICE_STATUS_OPTIONS = [
  { value: "active", label: "Activos" },
  { value: "inactive", label: "Inactivos" },
  { value: "all", label: "Todos" },
] as const;

/* Filtro de estado del catálogo (?status=). Por defecto, activos (no cuenta como filtro). */
export function ServicesFilters({ status }: { status: ServiceStatusFilter }) {
  const active: ActiveFilter[] = [];
  if (status !== "active") {
    const label = SERVICE_STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status;
    active.push({ key: "status", label: "Estado", value: label, param: status });
  }

  return (
    <FilterBar action="/activity/services" label="Filtrar servicios" submitLabel="Filtrar" active={active} collapsible>
      <FilterField id="services-status" label="Estado" className="min-w-[min(11rem,100%)]">
        <FilterSelect id="services-status" name="status" defaultValue={status}>
          {SERVICE_STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </FilterSelect>
      </FilterField>
    </FilterBar>
  );
}

/* Filtros de presupuestos (?status=&client=), formulario GET como el resto de listas (#40). */
export function QuotesFilters({ filters, clients }: { filters: QuoteFilters; clients: BillingClientOption[] }) {
  const active: ActiveFilter[] = [];
  if (filters.status !== "all") {
    active.push({ key: "status", label: "Estado", value: QUOTE_STATUS_LABEL[filters.status], param: filters.status });
  }
  if (filters.client !== "all") {
    const name = clients.find((client) => client.id === filters.client)?.name ?? "Cliente";
    active.push({ key: "client", label: "Cliente", value: name, param: filters.client });
  }

  return (
    <FilterBar
      action="/activity/quotes"
      label="Filtrar presupuestos"
      submitLabel="Filtrar"
      active={active}
      collapsible
    >
      <FilterField id="quotes-status" label="Estado" className="min-w-[min(10rem,100%)]">
        <FilterSelect id="quotes-status" name="status" defaultValue={filters.status}>
          <option value="all">Todos</option>
          {QUOTE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {QUOTE_STATUS_LABEL[status]}
            </option>
          ))}
        </FilterSelect>
      </FilterField>
      <FilterField id="quotes-client" label="Cliente" className="min-w-[min(14rem,100%)] flex-1">
        <FilterSelect id="quotes-client" name="client" defaultValue={filters.client}>
          <option value="all">Todos los clientes</option>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.is_active ? client.name : `${client.name} (inactivo)`}
            </option>
          ))}
        </FilterSelect>
      </FilterField>
    </FilterBar>
  );
}
