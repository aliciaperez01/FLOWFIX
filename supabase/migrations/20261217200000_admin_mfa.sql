-- FlowFix · Doble factor de administradores (RN-14; docs/DATABASE.md §3 profiles; Issue #101).
-- 1. profiles.is_demo: usuario de demo para evaluación, exento de MFA; nunca principal.
-- 2. Trigger profiles_protect_demo: los roles de la app (authenticated, anon) no pueden
--    asignar ni quitar la marca; solo postgres y service_role (script de #102).
-- 3. current_user_role() devuelve null a un admin no demo cuya sesión no sea aal2
--    (claim `aal` del JWT). RLS, is_admin() y las RPC de admin dependen de ella.
-- No destructiva: añade columna con default y redefine la función sin cambiar su firma.

-- ---------------------------------------------------------------------------
-- 1. Columna
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column is_demo boolean not null default false,
  add constraint profiles_demo_not_owner check (not (is_demo and is_owner));

-- ---------------------------------------------------------------------------
-- 2. Trigger de protección (mismo patrón que profiles_protect_owner)
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER a propósito: con SECURITY DEFINER current_user sería el dueño de
-- la función. Se mira también el GUC `role` (SET ROLE de PostgREST), que se conserva
-- dentro de funciones SECURITY DEFINER.
create function public.profiles_protect_demo()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_app_role boolean :=
    current_user in ('authenticated', 'anon')
    or coalesce(current_setting('role', true), '') in ('authenticated', 'anon');
begin
  if not v_app_role then
    return new;
  end if;

  if (tg_op = 'INSERT' and new.is_demo)
     or (tg_op = 'UPDATE' and new.is_demo is distinct from old.is_demo) then
    raise exception 'RN-14: la marca de usuario de demo solo la asigna el servidor'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger profiles_protect_demo
  before insert or update on public.profiles
  for each row execute function public.profiles_protect_demo();

-- ---------------------------------------------------------------------------
-- 3. current_user_role con MFA (igual que en 20261201200110 + comprobación de aal)
-- ---------------------------------------------------------------------------
-- Sin sesión (seed, service_role, migraciones) auth.uid() es null y devuelve null,
-- como antes. Técnicos y admins de demo no cambian.
create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when p.role = 'admin'
                and not p.is_demo
                and coalesce(auth.jwt() ->> 'aal', '') <> 'aal2'
             then null
           else p.role
         end
  from public.profiles p
  where p.id = auth.uid() and p.is_active
$$;
