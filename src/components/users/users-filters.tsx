import { FilterBar, FilterField, FilterSearch, FilterSelect, type ActiveFilter } from "@/components/flow/filters";
import type { UserFilters } from "@/lib/validation/users";

const STATUS_OPTIONS = [
  { value: "active", label: "Activos" },
  { value: "inactive", label: "Bloqueados" },
  { value: "all", label: "Todos" },
] as const;

/*
 * Búsqueda y filtro de estado (F-USR-1) como formulario GET (?q=&status=):
 * se puede compartir y funciona sin JavaScript. Por defecto, activos.
 */
export function UsersFilters({ filters }: { filters: UserFilters }) {
  const active: ActiveFilter[] = [];
  if (filters.q) active.push({ key: "q", label: "Texto", value: `«${filters.q}»`, param: filters.q });
  if (filters.status !== "active") {
    const label = STATUS_OPTIONS.find((option) => option.value === filters.status)?.label ?? filters.status;
    active.push({ key: "status", label: "Estado", value: label, param: filters.status });
  }

  return (
    <FilterBar action="/users" label="Buscar usuarios" submitLabel="Buscar" active={active} className="flex-1" fieldsClassName="md:flex-nowrap" collapsible>
      <FilterField id="users-q" label="Buscar" className="min-w-56 flex-1">
        <FilterSearch id="users-q" defaultValue={filters.q} placeholder="Nombre o email" />
      </FilterField>
      <FilterField id="users-status" label="Estado">
        <FilterSelect id="users-status" name="status" defaultValue={filters.status}>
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
