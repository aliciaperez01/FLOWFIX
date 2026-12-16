-- FlowFix · Admin principal protegido (RN-12; docs/DATABASE.md §3 profiles; Issue #84).
-- 1. profiles.is_owner: como máximo un principal y siempre admin.
-- 2. Trigger que, para los roles de la app (authenticated, anon), impide asignar o
--    quitar la marca y, sobre la fila del principal, desactivarla o cambiarle el rol.
--    postgres y service_role quedan fuera: la marca se asigna desde SQL.
-- 3. set_user_active y revoke_user_sessions rechazan al principal (42501).
-- 4. list_users devuelve is_owner.
-- No destructiva: añade columna con default y redefine funciones sin cambiar firmas
-- (salvo el retorno de list_users, que obliga a recrearla).

-- ---------------------------------------------------------------------------
-- 1. Columna
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column is_owner boolean not null default false,
  add constraint profiles_owner_is_admin check (not is_owner or role = 'admin');

create unique index profiles_single_owner on public.profiles (is_owner) where is_owner;

-- ---------------------------------------------------------------------------
-- 2. Trigger de protección
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER a propósito: con SECURITY DEFINER current_user sería siempre el
-- dueño de la función y la comprobación nunca se aplicaría. Además se mira el GUC
-- `role` (SET ROLE de PostgREST), que se conserva aunque el UPDATE se haga dentro
-- de otra función SECURITY DEFINER. La función no necesita privilegios: solo lanza.
create function public.profiles_protect_owner()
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

  if tg_op = 'INSERT' then
    if new.is_owner then
      raise exception 'RN-12: la marca de administrador principal solo se asigna desde SQL'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.is_owner is distinct from old.is_owner then
    raise exception 'RN-12: la marca de administrador principal solo se asigna desde SQL'
      using errcode = '42501';
  end if;

  if old.is_owner and (not new.is_active or new.role is distinct from old.role) then
    raise exception 'RN-12: no se puede bloquear ni cambiar el rol del administrador principal'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger profiles_protect_owner
  before insert or update on public.profiles
  for each row execute function public.profiles_protect_owner();

-- ---------------------------------------------------------------------------
-- 3a. revoke_user_sessions: igual que en 20261202230000 + rechazo del principal
-- ---------------------------------------------------------------------------
create or replace function public.revoke_user_sessions(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede revocar sesiones'
      using errcode = '42501';
  end if;

  if p_user_id = auth.uid() then
    raise exception 'Un administrador no puede revocar sus propias sesiones'
      using errcode = '23514';
  end if;

  if exists (select 1 from public.profiles p where p.id = p_user_id and p.is_owner) then
    raise exception 'RN-12: no se pueden revocar las sesiones del administrador principal'
      using errcode = '42501';
  end if;

  delete from auth.sessions where user_id = p_user_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3b. set_user_active: igual que en 20261204210000 + rechazo del principal
-- ---------------------------------------------------------------------------
create or replace function public.set_user_active(
  p_user_id uuid,
  p_active boolean
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_full_name text;
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede bloquear o desbloquear usuarios'
      using errcode = '42501';
  end if;

  if p_user_id = auth.uid() then
    raise exception 'Un administrador no puede cambiar su propio acceso'
      using errcode = '23514';
  end if;

  if exists (select 1 from public.profiles p where p.id = p_user_id and p.is_owner) then
    raise exception 'RN-12: no se puede cambiar el acceso del administrador principal'
      using errcode = '42501';
  end if;

  update public.profiles
     set is_active = p_active
   where id = p_user_id
  returning full_name into v_full_name;

  if v_full_name is null then
    raise exception 'El usuario % no existe', p_user_id
      using errcode = 'P0002';
  end if;

  -- Al bloquear, el técnico deja de ser asignable y se cierran sus sesiones.
  -- Desbloquear no reactiva su ficha: se reactiva aparte desde /technicians.
  if not p_active then
    update public.technicians
       set is_active = false
     where profile_id = p_user_id
       and is_active;

    perform public.revoke_user_sessions(p_user_id);
  end if;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(),
    case when p_active then 'activate' else 'deactivate' end,
    'profile',
    p_user_id,
    jsonb_build_object('full_name', v_full_name)
  );

  return v_full_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. list_users con is_owner (cambia el tipo de retorno: drop + create)
-- ---------------------------------------------------------------------------
drop function public.list_users();

create function public.list_users()
returns table (
  id uuid,
  full_name text,
  email text,
  role public.user_role,
  is_active boolean,
  is_owner boolean,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede listar usuarios'
      using errcode = '42501';
  end if;

  return query
    select p.id, p.full_name, u.email::text, p.role, p.is_active, p.is_owner, p.created_at
      from public.profiles p
      join auth.users u on u.id = p.id
     order by p.full_name;
end;
$$;

revoke all on function public.list_users() from public, anon;
grant execute on function public.list_users() to authenticated;
