import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { UserFilters } from "@/lib/validation/users";

const STATUS_OPTIONS = [
  { value: "active", label: "Activos" },
  { value: "inactive", label: "Bloqueados" },
  { value: "all", label: "Todos" },
] as const;

/*
 * Búsqueda y filtro de estado (F-USR-1) como formulario GET (?q=&status=):
 * se puede compartir y funciona sin JavaScript.
 */
export function UsersFilters({ filters }: { filters: UserFilters }) {
  return (
    <form
      method="get"
      action="/users"
      role="search"
      aria-label="Buscar usuarios"
      className="flex flex-wrap items-end gap-3"
    >
      <div className="flex min-w-56 flex-1 flex-col gap-2">
        <Label htmlFor="users-q">Buscar</Label>
        <Input
          id="users-q"
          name="q"
          type="search"
          defaultValue={filters.q}
          placeholder="Nombre o email"
          maxLength={100}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="users-status">Estado</Label>
        <select
          id="users-status"
          name="status"
          defaultValue={filters.status}
          className="h-9 rounded-sm border border-input bg-panel px-2.5 text-sm text-text-strong transition-[border-color,box-shadow] outline-none hover:border-struct focus-visible:border-struct focus-visible:ring-3 focus-visible:ring-accent/55"
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" variant="outline">
        <Search aria-hidden="true" />
        Buscar
      </Button>
    </form>
  );
}
