import type { Metadata } from "next";

import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { ListPagination } from "@/components/flow/list-pagination";
import { UserFormDialog } from "@/components/users/user-form-dialog";
import { UsersFilters } from "@/components/users/users-filters";
import { UsersList } from "@/components/users/users-list";
import { requireRole } from "@/lib/auth/session";
import { listHref, paginate, parsePage } from "@/lib/pagination";
import { listUsers } from "@/lib/users/queries";
import { parseUserFilters } from "@/lib/validation/users";

/* El título también va tras el guard, como en /clients (RN-05). */
export async function generateMetadata(): Promise<Metadata> {
  await requireRole("admin");
  return { title: "Usuarios" };
}

/* Protegida por su propio guard (puede redirigir): fuera de la validación de `instant`. */
export const instant = false;

/*
 * Gestión de usuarios (F-USR-1..3). Guard en la página (además del layout)
 * para que ningún dato llegue en el RSC payload a otro rol; `listUsers`
 * vuelve a comprobarlo antes de leer. Lista compacta paginada (#48, ?page=).
 */
export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const currentUser = await requireRole("admin");
  const params = await searchParams;
  const filters = parseUserFilters(params);
  const users = await listUsers(filters);
  const list = paginate(users, parsePage(params.page));
  const query = { q: filters.q, status: filters.status === "active" ? "" : filters.status };

  return (
    <div className="flex flex-col gap-4">
      <ActionAnnouncer
        before={
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <h1 className="text-2xl font-semibold text-text-strong">Usuarios</h1>
              <p className="text-sm text-muted-foreground">
                {users.length === 1 ? "1 usuario" : `${users.length} usuarios`}
              </p>
            </div>
            <UserFormDialog />
          </header>
        }
      >
        <UsersFilters filters={filters} />
        <UsersList users={list.items} currentUserId={currentUser.id} />
        <ListPagination
          label="Paginación de usuarios"
          page={list.page}
          pageCount={list.pageCount}
          prevHref={listHref("/users", query, list.page - 1)}
          nextHref={listHref("/users", query, list.page + 1)}
        />
      </ActionAnnouncer>
    </div>
  );
}
