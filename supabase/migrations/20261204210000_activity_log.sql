-- FLOW · Registro de actividad completo (docs/DATABASE.md activity_logs y §4; SPEC F-ACT-1; Issue #35).
-- 1. `activate` como acción propia (reactivar cliente, técnico o usuario).
-- 2. Trigger SECURITY DEFINER: registra `status_change` cuando el técnico cambia el estado de su orden.
-- 3. Clientes pasan a RPC (create_client, update_client, set_client_active) con el registro en la
--    misma transacción. SECURITY INVOKER: la RLS sigue aplicando. Errores: 42501 (no admin),
--    P0002 (cliente inexistente), 23505 (CIF/NIF duplicado, lo lanza la restricción unique).
-- 4. set_technician_active y set_user_active registran `activate` al reactivar.

-- ---------------------------------------------------------------------------
-- 1. Acción `activate`
-- ---------------------------------------------------------------------------
alter table public.activity_logs drop constraint activity_logs_action_check;
alter table public.activity_logs
  add constraint activity_logs_action_check
  check (action in ('create', 'update', 'deactivate', 'activate', 'assign', 'status_change', 'cancel'));

-- ---------------------------------------------------------------------------
-- 2. Actividad del técnico
-- ---------------------------------------------------------------------------
-- Solo si quien cambia es técnico: las RPC del admin ya registran sus cambios (no se duplica).
-- SECURITY DEFINER porque el técnico no tiene permiso de inserción en activity_logs (RLS).
create function public.log_technician_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status
     and public.current_user_role() = 'technician' then
    insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
    values (
      auth.uid(), 'status_change', 'work_order', new.id,
      jsonb_build_object('code', new.code, 'from', old.status, 'to', new.status)
    );
  end if;
  return null;
end;
$$;

revoke all on function public.log_technician_status_change() from public, anon, authenticated;

create trigger work_orders_log_technician_status
  after update of status on public.work_orders
  for each row
  execute function public.log_technician_status_change();

-- ---------------------------------------------------------------------------
-- 3. Clientes
-- ---------------------------------------------------------------------------
create function public.create_client(
  p_name text,
  p_tax_id text,
  p_contact_name text,
  p_email text,
  p_phone text,
  p_address text
)
returns table (id uuid, name text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text;
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede crear clientes'
      using errcode = '42501';
  end if;

  insert into public.clients as c (name, tax_id, contact_name, email, phone, address)
  values (p_name, p_tax_id, p_contact_name, p_email, p_phone, p_address)
  returning c.id, c.name into v_id, v_name;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'create', 'client', v_id, jsonb_build_object('name', v_name));

  return query select v_id, v_name;
end;
$$;

create function public.update_client(
  p_id uuid,
  p_name text,
  p_tax_id text,
  p_contact_name text,
  p_email text,
  p_phone text,
  p_address text
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_name text;
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede editar clientes'
      using errcode = '42501';
  end if;

  update public.clients c
     set name = p_name,
         tax_id = p_tax_id,
         contact_name = p_contact_name,
         email = p_email,
         phone = p_phone,
         address = p_address
   where c.id = p_id
  returning c.name into v_name;

  if v_name is null then
    raise exception 'El cliente % no existe', p_id using errcode = 'P0002';
  end if;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'update', 'client', p_id, jsonb_build_object('name', v_name));

  return v_name;
end;
$$;

create function public.set_client_active(
  p_id uuid,
  p_active boolean
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_name text;
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede cambiar el estado de un cliente'
      using errcode = '42501';
  end if;

  update public.clients c
     set is_active = p_active
   where c.id = p_id
  returning c.name into v_name;

  if v_name is null then
    raise exception 'El cliente % no existe', p_id using errcode = 'P0002';
  end if;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(),
    case when p_active then 'activate' else 'deactivate' end,
    'client',
    p_id,
    jsonb_build_object('name', v_name)
  );

  return v_name;
end;
$$;

revoke all on function public.create_client(text, text, text, text, text, text) from public, anon;
revoke all on function public.update_client(uuid, text, text, text, text, text, text) from public, anon;
revoke all on function public.set_client_active(uuid, boolean) from public, anon;
grant execute on function public.create_client(text, text, text, text, text, text) to authenticated;
grant execute on function public.update_client(uuid, text, text, text, text, text, text) to authenticated;
grant execute on function public.set_client_active(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Reactivar técnico y usuario → `activate`
-- ---------------------------------------------------------------------------
-- Igual que en 20261202192637_technician_rpc.sql salvo la acción al reactivar.
create or replace function public.set_technician_active(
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
    case when p_active then 'activate' else 'deactivate' end,
    'technician',
    p_id,
    jsonb_build_object('full_name', v_full_name)
  );

  return v_full_name;
end;
$$;

-- Igual que en 20261202230000_revoke_user_sessions.sql salvo la acción al reactivar.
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
