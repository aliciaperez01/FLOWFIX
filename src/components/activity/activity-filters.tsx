import { FilterBar, FilterDate, formatFilterDay, FilterField, FilterSelect, type ActiveFilter } from "@/components/flow/filters";
import { ACTIVITY_ENTITY_TYPES, type ActivityFilters } from "@/lib/activity/filters";
import type { ActivityActorOption } from "@/lib/activity/queries";
import { ENTITY_TYPE_LABEL } from "@/lib/activity/summary";

/*
 * Filtros del registro (F-ACT-1) como formulario GET: se pueden compartir y
 * funcionan sin JavaScript. Al filtrar (o quitar un filtro) se vuelve a la
 * primera página. Columnas según el ancho del formulario en rem (@container).
 */
export function ActivityFilters({
  filters,
  actors,
}: {
  filters: ActivityFilters;
  actors: ActivityActorOption[];
}) {
  const active: ActiveFilter[] = [];
  if (filters.type !== "all") {
    active.push({ key: "type", label: "Tipo", value: ENTITY_TYPE_LABEL[filters.type], param: filters.type });
  }
  if (filters.actor !== "all") {
    const actor = actors.find((option) => option.id === filters.actor);
    active.push({ key: "actor", label: "Persona", value: actor?.name ?? "Desconocida", param: filters.actor });
  }
  if (filters.from) active.push({ key: "from", label: "Desde", value: formatFilterDay(filters.from), param: filters.from });
  if (filters.to) active.push({ key: "to", label: "Hasta", value: formatFilterDay(filters.to), param: filters.to });

  return (
    <div className="@container">
    <FilterBar
      action="/activity"
      label="Filtrar actividad"
      submitLabel="Filtrar"
      active={active}
      fieldsClassName="grid @min-[24rem]:grid-cols-2 @min-[46rem]:grid-cols-[repeat(4,minmax(0,1fr))_auto]"
      submitClassName="justify-self-end @min-[24rem]:col-span-2 @min-[46rem]:col-span-1"
      collapsible
    >
      <FilterField id="activity-type" label="Tipo de elemento">
        <FilterSelect id="activity-type" name="type" defaultValue={filters.type}>
          <option value="all">Todos</option>
          {ACTIVITY_ENTITY_TYPES.map((type) => (
            <option key={type} value={type}>
              {ENTITY_TYPE_LABEL[type]}
            </option>
          ))}
        </FilterSelect>
      </FilterField>
      <FilterField id="activity-actor" label="Persona">
        <FilterSelect id="activity-actor" name="actor" defaultValue={filters.actor}>
          <option value="all">Todas</option>
          {actors.map((actor) => (
            <option key={actor.id} value={actor.id}>
              {actor.is_active ? actor.name : `${actor.name} (bloqueado)`}
            </option>
          ))}
        </FilterSelect>
      </FilterField>
      <FilterField id="activity-from" label="Desde">
        <FilterDate id="activity-from" name="from" defaultValue={filters.from} />
      </FilterField>
      <FilterField id="activity-to" label="Hasta">
        <FilterDate id="activity-to" name="to" defaultValue={filters.to} />
      </FilterField>
    </FilterBar>
    </div>
  );
}
