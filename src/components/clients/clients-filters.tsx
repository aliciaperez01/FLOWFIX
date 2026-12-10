import { FilterBar, FilterField, FilterSearch, FilterSelect, type ActiveFilter } from "@/components/flow/filters";
import type { ClientFilters } from "@/lib/validation/clients";

const STATUS_OPTIONS = [
  { value: "active", label: "Activos" },
  { value: "inactive", label: "Inactivos" },
  { value: "all", label: "Todos" },
] as const;

/*
 * Búsqueda y filtro de estado (F-CLI-1) como formulario GET: el estado vive en la
 * URL (?q=&status=), se puede compartir y funciona sin JavaScript.
 * Estado por defecto: activos (no cuenta como filtro activo).
 */
export function ClientsFilters({ filters }: { filters: ClientFilters }) {
  const active: ActiveFilter[] = [];
  if (filters.q) active.push({ key: "q", label: "Texto", value: `«${filters.q}»`, param: filters.q });
  if (filters.status !== "active") {
    const label = STATUS_OPTIONS.find((option) => option.value === filters.status)?.label ?? filters.status;
    active.push({ key: "status", label: "Estado", value: label, param: filters.status });
  }

  return (
    <FilterBar action="/clients" label="Buscar clientes" submitLabel="Buscar" active={active} className="flex-1" fieldsClassName="md:flex-nowrap" collapsible>
      <FilterField id="clients-q" label="Buscar" className="min-w-56 flex-1">
        <FilterSearch id="clients-q" defaultValue={filters.q} placeholder="Nombre, CIF/NIF o email" />
      </FilterField>
      <FilterField id="clients-status" label="Estado">
        <FilterSelect id="clients-status" name="status" defaultValue={filters.status}>
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </FilterSelect>
      </FilterField>
    </FilterBar>
  );
}
