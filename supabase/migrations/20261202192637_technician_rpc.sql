-- FLOW · Escrituras atómicas de técnicos (docs/DATABASE.md §4, «Funciones RPC»; Issue #17).
-- Cada función es una transacción: o se guarda todo (incluido activity_logs, RN-04) o nada.
-- SECURITY INVOKER: la RLS sigue aplicando. Errores: 42501 (no admin) y P0002 (técnico inexistente).

create function public.update_technician(
  p_id uuid,
  p_full_name text,
  p_phone text,
  p_specialty text
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_profile_id uuid;
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede editar técnicos'
      using errcode = '42501';
  end if;

  update public.technicians
     set phone = p_phone,
         specialty = p_specialty
   where id = p_id
  returning profile_id into v_profile_id;

  if v_profile_id is null then
    raise exception 'El técnico % no existe', p_id
      using errcode = 'P0002';
  end if;

  update public.profiles
     set full_name = p_full_name
   where id = v_profile_id
     and full_name is distinct from p_full_name;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'update', 'technician', p_id, jsonb_build_object('full_name', p_full_name));

  return p_full_name;
end;
$$;

create function public.set_technician_active(
  p_id uuid,
  p_active boolean
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_full_name text;
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede cambiar el estado de un técnico'
      using errcode = '42501';
  end if;

  update public.technicians
     set is_active = p_active
   where id = p_id
  returning profile_id into v_profile_id;

  if v_profile_id is null then
    raise exception 'El técnico % no existe', p_id
      using errcode = 'P0002';
  end if;

  select p.full_name into v_full_name
    from public.profiles p
   where p.id = v_profile_id;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(),
    case when p_active then 'update' else 'deactivate' end,
    'technician',
    p_id,
    case
      when p_active then jsonb_build_object('full_name', v_full_name, 'is_active', true)
      else jsonb_build_object('full_name', v_full_name)
    end
  );

  return v_full_name;
end;
$$;

revoke all on function public.update_technician(uuid, text, text, text) from public, anon;
revoke all on function public.set_technician_active(uuid, boolean) from public, anon;
grant execute on function public.update_technician(uuid, text, text, text) to authenticated;
grant execute on function public.set_technician_active(uuid, boolean) to authenticated;
