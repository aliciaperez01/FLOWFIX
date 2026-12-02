-- FLOW · Gestión de usuarios (docs/DATABASE.md §4, «Funciones RPC»; SPEC §3.7; Issue #19).
-- No hay trigger sobre auth.users: el perfil lo crea register_user_profile tras el alta en Auth.
-- register_user_profile y set_user_active son SECURITY INVOKER (la RLS sigue aplicando).
-- list_users es SECURITY DEFINER solo porque necesita leer auth.users (email).
-- Errores: 42501 (no admin), P0002 (usuario inexistente), 23514 (regla: bloquearse a sí mismo).

create function public.register_user_profile(
  p_user_id uuid,
  p_full_name text,
  p_role public.user_role,
  p_phone text,
  p_specialty text
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede dar de alta usuarios'
      using errcode = '42501';
  end if;

  insert into public.profiles (id, full_name, role)
  values (p_user_id, p_full_name, p_role);

  if p_role = 'technician' then
    insert into public.technicians (profile_id, phone, specialty)
    values (p_user_id, p_phone, p_specialty);
  end if;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(),
    'create',
    'profile',
    p_user_id,
    jsonb_build_object('full_name', p_full_name, 'role', p_role)
  );

  return p_full_name;
end;
$$;

create function public.set_user_active(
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

  update public.profiles
     set is_active = p_active
   where id = p_user_id
  returning full_name into v_full_name;

  if v_full_name is null then
    raise exception 'El usuario % no existe', p_user_id
      using errcode = 'P0002';
  end if;

  -- Al bloquear, el técnico deja de ser asignable. Desbloquear no reactiva su
  -- ficha: se reactiva aparte desde /technicians.
  if not p_active then
    update public.technicians
       set is_active = false
     where profile_id = p_user_id
       and is_active;
  end if;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(),
    case when p_active then 'update' else 'deactivate' end,
    'profile',
    p_user_id,
    case
      when p_active then jsonb_build_object('full_name', v_full_name, 'is_active', true)
      else jsonb_build_object('full_name', v_full_name)
    end
  );

  return v_full_name;
end;
$$;

create function public.list_users()
returns table (
  id uuid,
  full_name text,
  email text,
  role public.user_role,
  is_active boolean,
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
    select p.id, p.full_name, u.email::text, p.role, p.is_active, p.created_at
      from public.profiles p
      join auth.users u on u.id = p.id
     order by p.full_name;
end;
$$;

revoke all on function public.register_user_profile(uuid, text, public.user_role, text, text) from public, anon;
revoke all on function public.set_user_active(uuid, boolean) from public, anon;
revoke all on function public.list_users() from public, anon;
grant execute on function public.register_user_profile(uuid, text, public.user_role, text, text) to authenticated;
grant execute on function public.set_user_active(uuid, boolean) to authenticated;
grant execute on function public.list_users() to authenticated;
