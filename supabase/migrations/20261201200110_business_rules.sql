-- FLOW · Reglas de negocio en BD (docs/DATABASE.md §4; SPEC §4 y RN-01…RN-06).
-- Errores: SQLSTATE 23514 (regla de negocio) o 42501 (permiso), mensaje con prefijo RN-xx.
-- Si no hay sesión (auth.uid() nulo: seed, service_role, migraciones) se aplican igualmente
-- el grafo de transiciones y las reglas de datos, pero no las comprobaciones por rol.

-- ---------------------------------------------------------------------------
-- Funciones auxiliares de rol (el rol sale siempre de profiles)
-- Nota: se llama current_user_role() porque CURRENT_ROLE es palabra reservada de SQL.
-- ---------------------------------------------------------------------------
create function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid() and p.is_active
$$;

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_user_role() = 'admin', false)
$$;

create function public.current_technician_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.id
  from public.technicians t
  join public.profiles p on p.id = t.profile_id
  where p.id = auth.uid()
    and p.is_active
    and p.role = 'technician'
    and t.is_active
$$;

revoke all on function public.current_user_role() from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.current_technician_id() from public, anon;
grant execute on function public.current_user_role() to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.current_technician_id() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger clients_set_updated_at before update on public.clients
  for each row execute function public.set_updated_at();
create trigger technicians_set_updated_at before update on public.technicians
  for each row execute function public.set_updated_at();
create trigger work_orders_set_updated_at before update on public.work_orders
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- technicians.profile_id debe apuntar a un perfil con role = 'technician'
-- ---------------------------------------------------------------------------
create function public.technicians_check_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p where p.id = new.profile_id and p.role = 'technician'
  ) then
    raise exception 'El perfil % no tiene rol technician', new.profile_id
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger technicians_check_profile_role
  before insert or update of profile_id on public.technicians
  for each row execute function public.technicians_check_profile_role();

create function public.profiles_check_role_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role <> 'technician'
     and exists (select 1 from public.technicians t where t.profile_id = new.id) then
    raise exception 'El perfil % tiene ficha de técnico; no puede cambiar de rol', new.id
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger profiles_check_role_change
  before update of role on public.profiles
  for each row execute function public.profiles_check_role_change();

-- ---------------------------------------------------------------------------
-- work_orders: RN-01, RN-03 (fechas no futuras), transiciones SPEC §4, RN-05
-- ---------------------------------------------------------------------------
create function public.work_orders_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_role     public.user_role;
  v_now      timestamptz := clock_timestamp();
  v_from     public.work_order_status;
  v_to       public.work_order_status := new.status;
  v_tech_chg boolean;
begin
  -- Rol (RN-05): con sesión, el usuario debe tener perfil activo.
  if v_uid is not null then
    v_role := public.current_user_role();
    if v_role is null then
      raise exception 'RN-05: usuario sin perfil activo' using errcode = '42501';
    end if;
  end if;

  -- RN-03: started_at y completed_at no pueden ser futuras.
  if new.started_at is not null
     and (tg_op = 'INSERT' or new.started_at is distinct from old.started_at)
     and new.started_at > v_now then
    raise exception 'RN-03: started_at no puede ser futura' using errcode = '23514';
  end if;
  if new.completed_at is not null
     and (tg_op = 'INSERT' or new.completed_at is distinct from old.completed_at)
     and new.completed_at > v_now then
    raise exception 'RN-03: completed_at no puede ser futura' using errcode = '23514';
  end if;

  -- RN-01: cliente activo (al crear o al cambiarlo).
  if (tg_op = 'INSERT' or new.client_id is distinct from old.client_id)
     and not exists (select 1 from public.clients c where c.id = new.client_id and c.is_active) then
    raise exception 'RN-01: el cliente no existe o está desactivado' using errcode = '23514';
  end if;

  -- RN-01: técnico existente y activo (al asignar o reasignar).
  if new.technician_id is not null
     and (tg_op = 'INSERT' or new.technician_id is distinct from old.technician_id)
     and not exists (
       select 1
       from public.technicians t
       join public.profiles p on p.id = t.profile_id
       where t.id = new.technician_id and t.is_active and p.is_active
     ) then
    raise exception 'RN-01: el técnico no existe o está desactivado' using errcode = '23514';
  end if;

  -- pending = sin técnico (SPEC §4).
  if new.status = 'pending' and new.technician_id is not null then
    raise exception 'SPEC §4: una orden pending no puede tener técnico' using errcode = '23514';
  end if;

  -- ---------------- INSERT ----------------
  if tg_op = 'INSERT' then
    if v_role = 'technician' then
      raise exception 'RN-05: un técnico no puede crear órdenes' using errcode = '42501';
    end if;
    if new.status not in ('pending', 'assigned') then
      raise exception 'SPEC §4: una orden solo se crea como pending o assigned' using errcode = '23514';
    end if;
    return new;
  end if;

  -- ---------------- UPDATE ----------------
  v_from := old.status;
  v_tech_chg := new.technician_id is distinct from old.technician_id;

  if v_from in ('completed', 'cancelled') then
    raise exception 'SPEC §4: la orden está % y no se puede modificar', v_from using errcode = '23514';
  end if;

  if new.code is distinct from old.code or new.created_by is distinct from old.created_by then
    raise exception 'code y created_by no se pueden modificar' using errcode = '23514';
  end if;

  -- Grafo de transiciones (SPEC §4).
  if v_from <> v_to then
    if not (
         (v_from = 'pending'     and v_to = 'assigned')
      or (v_from = 'assigned'    and v_to = 'pending')
      or (v_from = 'assigned'    and v_to = 'in_progress')
      or (v_from = 'in_progress' and v_to = 'completed')
      or (v_from in ('pending', 'assigned', 'in_progress') and v_to = 'cancelled')
    ) then
      raise exception 'SPEC §4: transición % → % no permitida', v_from, v_to using errcode = '23514';
    end if;
    -- El técnico solo cambia al asignar/reasignar/desasignar.
    if v_tech_chg and not (
         (v_from = 'pending'  and v_to = 'assigned')
      or (v_from = 'assigned' and v_to = 'pending')
    ) then
      raise exception 'SPEC §4: no se puede cambiar el técnico en la transición % → %', v_from, v_to
        using errcode = '23514';
    end if;
  elsif v_tech_chg and v_from <> 'assigned' then
    -- Reasignar solo es assigned → assigned.
    raise exception 'SPEC §4: solo se reasignan órdenes en estado assigned' using errcode = '23514';
  end if;

  -- Permisos por rol (RN-05).
  if v_role = 'technician' then
    if old.technician_id is distinct from public.current_technician_id() then
      raise exception 'RN-05: la orden no está asignada a este técnico' using errcode = '42501';
    end if;
    if new.client_id        is distinct from old.client_id
       or new.technician_id   is distinct from old.technician_id
       or new.title           is distinct from old.title
       or new.description     is distinct from old.description
       or new.priority        is distinct from old.priority
       or new.scheduled_start is distinct from old.scheduled_start
       or new.scheduled_end   is distinct from old.scheduled_end then
      raise exception 'RN-05: un técnico solo puede modificar status, started_at, completed_at y resolution_notes'
        using errcode = '42501';
    end if;
    if v_from <> v_to then
      if not ((v_from = 'assigned' and v_to = 'in_progress')
              or (v_from = 'in_progress' and v_to = 'completed')) then
        raise exception 'RN-05: transición % → % no permitida al técnico', v_from, v_to
          using errcode = '42501';
      end if;
    elsif v_from <> 'in_progress' then
      raise exception 'RN-05: el técnico solo edita órdenes en curso o al cambiar de estado'
        using errcode = '42501';
    end if;
  elsif v_role = 'admin' then
    if (v_from = 'assigned' and v_to = 'in_progress')
       or (v_from = 'in_progress' and v_to = 'completed') then
      raise exception 'RN-05: la transición % → % corresponde al técnico asignado', v_from, v_to
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger work_orders_before_write
  before insert or update on public.work_orders
  for each row execute function public.work_orders_before_write();

-- ---------------------------------------------------------------------------
-- RN-04: historial automático de estado y asignación
-- ---------------------------------------------------------------------------
create function public.work_orders_log_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.work_order_history (
    work_order_id, from_status, to_status, from_technician_id, to_technician_id, changed_by, created_at
  ) values (
    new.id,
    case when tg_op = 'INSERT' then null else old.status end,
    new.status,
    case when tg_op = 'INSERT' then null else old.technician_id end,
    new.technician_id,
    coalesce(auth.uid(), new.created_by),
    clock_timestamp()
  );
  return null;
end;
$$;

create trigger work_orders_history_on_insert
  after insert on public.work_orders
  for each row execute function public.work_orders_log_history();

create trigger work_orders_history_on_update
  after update of status, technician_id on public.work_orders
  for each row
  when (old.status is distinct from new.status
        or old.technician_id is distinct from new.technician_id)
  execute function public.work_orders_log_history();

-- ---------------------------------------------------------------------------
-- RN-04 / RN-06: historial y auditoría de solo inserción (para cualquier rol)
-- ---------------------------------------------------------------------------
create function public.prevent_modification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'RN-04: % es de solo inserción', tg_table_name using errcode = '42501';
end;
$$;

create trigger work_order_history_append_only
  before update or delete on public.work_order_history
  for each row execute function public.prevent_modification();
create trigger work_order_history_no_truncate
  before truncate on public.work_order_history
  for each statement execute function public.prevent_modification();

create trigger activity_logs_append_only
  before update or delete on public.activity_logs
  for each row execute function public.prevent_modification();
create trigger activity_logs_no_truncate
  before truncate on public.activity_logs
  for each statement execute function public.prevent_modification();
