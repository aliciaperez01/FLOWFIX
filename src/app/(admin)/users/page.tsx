import type { Metadata } from "next";

import { ActionAnnouncer } from "@/components/flow/action-announcer";
import { UserFormDialog } from "@/components/users/user-form-dialog";
import { UsersFilters } from "@/components/users/users-filters";
import { UsersTable } from "@/components/users/users-table";
import { requireRole } from "@/lib/auth/session";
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
 * vuelve a comprobarlo antes de leer.
 */
export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const currentUser = await requireRole("admin");
  const filters = parseUserFilters(await searchParams);
  const users = await listUsers(filters);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold text-text-strong">Usuarios</h1>
        <p className="text-sm text-muted-foreground">
          {users.length === 1 ? "1 usuario" : `${users.length} usuarios`}
        </p>
      </header>
      <ActionAnnouncer>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <UsersFilters filters={filters} />
          <UserFormDialog />
        </div>
        <UsersTable users={users} currentUserId={currentUser.id} />
      </ActionAnnouncer>
    </div>
  );
}
