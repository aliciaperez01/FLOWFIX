import Link from "next/link";
import { Search } from "lucide-react";

import { SELECT_CLASS } from "@/components/work-orders/field-styles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ACTIVITY_ENTITY_TYPES, type ActivityFilters } from "@/lib/activity/filters";
import type { ActivityActorOption } from "@/lib/activity/queries";
import { ENTITY_TYPE_LABEL } from "@/lib/activity/summary";

/*
 * Filtros del registro (F-ACT-1) como formulario GET: se pueden compartir y
 * funcionan sin JavaScript. Al filtrar se vuelve a la primera página.
 */
export function ActivityFilters({
  filters,
  actors,
}: {
  filters: ActivityFilters;
  actors: ActivityActorOption[];
}) {
  return (
    <form
      method="get"
      action="/activity"
      role="search"
      aria-label="Filtrar actividad"
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="activity-type">Tipo de elemento</Label>
        <select id="activity-type" name="type" defaultValue={filters.type} className={SELECT_CLASS}>
          <option value="all">Todos</option>
          {ACTIVITY_ENTITY_TYPES.map((type) => (
            <option key={type} value={type}>
              {ENTITY_TYPE_LABEL[type]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="activity-actor">Persona</Label>
        <select id="activity-actor" name="actor" defaultValue={filters.actor} className={SELECT_CLASS}>
          <option value="all">Todas</option>
          {actors.map((actor) => (
            <option key={actor.id} value={actor.id}>
              {actor.is_active ? actor.name : `${actor.name} (bloqueado)`}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="activity-from">Desde</Label>
        <Input id="activity-from" name="from" type="date" defaultValue={filters.from} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="activity-to">Hasta</Label>
        <Input id="activity-to" name="to" type="date" defaultValue={filters.to} />
      </div>
      <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-4">
        <Button type="submit" variant="outline">
          <Search aria-hidden="true" />
          Filtrar
        </Button>
        <Button asChild variant="ghost">
          <Link href="/activity">Quitar filtros</Link>
        </Button>
      </div>
    </form>
  );
}
