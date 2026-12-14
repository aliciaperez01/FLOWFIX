-- FlowFix · Turnos de técnicos (Issue #63; SPEC F-TEC-3/4, RN-09; DATABASE §2–§5).
-- Semana tipo (un turno por día ISO, como máximo 5 días: 2 libres) y excepciones por fecha
-- (off = libre, extra = turno en un día libre). Horas en Europe/Madrid: mañana 07–15,
-- tarde 14–22 (shift_window; misma constante en src/lib/shifts).
-- Las reglas viven en triggers para que se cumplan con cualquier rol (también service_role);
-- las RPC (SECURITY INVOKER, search_path = '') añaden permiso, registro en activity_logs y
-- mensajes claros. Errores: 42501 (no admin), P0002 (no existe), 23505 (excepción repetida),
-- 23514 con prefijos SHIFT_MAX_DAYS, SHIFT_REST_DAYS, SHIFT_EXTRA_ON_SHIFT_DAY,
-- SHIFT_OFF_HAS_ORDERS, SHIFT_INVALID y SHIFT_EXCEPTION_LOCKED.
-- Concurrencia: los triggers bloquean la fila del técnico (FOR UPDATE), la misma que bloqueará
-- la comprobación de asignaciones (RN-09), para que dos cambios simultáneos no rompan la regla.
-- set_technician_week rechaza (SHIFT_OFF_HAS_ORDERS) dejar Libre un día de la semana tipo si una
-- fecha de hoy en adelante con órdenes assigned/in_progress del técnico queda sin turno.
-- No cambia todavía la asignación ni la planificación (Issues siguientes).

-- ---------------------------------------------------------------------------
-- 1. Tipos y tablas
-- ---------------------------------------------------------------------------
create type public.shift_kind as enum ('morning', 'afternoon');
create type public.shift_exception_kind as enum ('off', 'extra');

create table public.technician_shifts (
  id            uuid primary key default gen_random_uuid(),
  technician_id uuid not null references public.technicians (id) on delete restrict,
  weekday       smallint not null check (weekday between 1 and 7),
  shift         public.shift_kind not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint technician_shifts_weekday_key unique (technician_id, weekday)
);

create table public.shift_exceptions (
  id            uuid primary key default gen_random_uuid(),
  technician_id uuid not null references public.technicians (id) on delete restrict,
  date          date not null,
  kind          public.shift_exception_kind not null,
  shift         public.shift_kind,
  reason        text check (reason is null or length(reason) <= 500),
  created_by    uuid not null references public.profiles (id) on delete restrict,
  created_at    timestamptz not null default now(),
  constraint shift_exceptions_date_key unique (technician_id, date),
  constraint shift_exceptions_shift_check check ((kind = 'extra') = (shift is not null))
);

create trigger technician_shifts_set_updated_at before update on public.technician_shifts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Funciones de consulta
-- ---------------------------------------------------------------------------
-- Ventana horaria de un turno (hora local Europe/Madrid).
create function public.shift_window(p_shift public.shift_kind)
returns table (start_time time, end_time time)
language sql
immutable
set search_path = ''
as $$
  select
    case p_shift when 'morning' then time '07:00' else time '14:00' end,
    case p_shift when 'morning' then time '15:00' else time '22:00' end
$$;

-- Turno de un técnico en un día: la excepción manda (off → NULL, extra → su turno);
-- si no hay excepción, el de la semana tipo. NULL = libre. Respeta la RLS (INVOKER).
create function public.technician_shift_on(p_technician_id uuid, p_date date)
returns public.shift_kind
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when exists (
      select 1 from public.shift_exceptions e
      where e.technician_id = p_technician_id and e.date = p_date
    ) then (
      select case when e.kind = 'extra' then e.shift end
      from public.shift_exceptions e
      where e.technician_id = p_technician_id and e.date = p_date
    )
    else (
      select s.shift
      from public.technician_shifts s
      where s.technician_id = p_technician_id
        and s.weekday = extract(isodow from p_date)::smallint
    )
  end
$$;

-- Días libres (sin turno) del técnico en la semana ISO (lunes a domingo) que contiene p_date.
create function public.shift_rest_days(p_technician_id uuid, p_date date)
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer
  from generate_series(0, 6) as g(n)
  where public.technician_shift_on(
    p_technician_id,
    p_date - (extract(isodow from p_date)::integer - 1) + g.n
  ) is null
$$;

-- ---------------------------------------------------------------------------
-- 3. Triggers de integridad (RN-09)
-- ---------------------------------------------------------------------------
-- Semana tipo: tras cada escritura (AFTER: ve todas las filas de la sentencia, así
-- set_technician_week puede reemplazar la semana con un DELETE + un INSERT).
create function public.technician_shifts_after_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Europe/Madrid')::date;
begin
  perform 1 from public.technicians t where t.id = new.technician_id for update;

  if (select count(*) from public.technician_shifts s where s.technician_id = new.technician_id) > 5 then
    raise exception 'SHIFT_MAX_DAYS: un técnico tiene como máximo 5 días con turno a la semana (2 libres)'
      using errcode = '23514';
  end if;

  -- Un turno extra futuro no puede caer en un día que ahora tiene turno en la semana tipo.
  if exists (
    select 1 from public.shift_exceptions e
    where e.technician_id = new.technician_id
      and e.kind = 'extra'
      and e.date >= v_today
      and extract(isodow from e.date)::smallint = new.weekday
  ) then
    raise exception 'SHIFT_EXTRA_ON_SHIFT_DAY: hay un turno extra futuro en un día que ahora tendría turno'
      using errcode = '23514';
  end if;

  -- Las semanas futuras con turnos extra deben conservar 2 días libres.
  if exists (
    select 1 from public.shift_exceptions e
    where e.technician_id = new.technician_id
      and e.kind = 'extra'
      and e.date >= v_today
      and public.shift_rest_days(e.technician_id, e.date) < 2
  ) then
    raise exception 'SHIFT_REST_DAYS: con esta semana tipo y los turnos extra, alguna semana tendría menos de 2 días libres'
      using errcode = '23514';
  end if;

  return null;
end;
$$;

create trigger technician_shifts_after_write
  after insert or update on public.technician_shifts
  for each row execute function public.technician_shifts_after_write();

-- Excepciones: no se editan (se borran y se crean); reglas de extra y off.
create function public.shift_exceptions_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_day_start timestamptz;
  v_day_end timestamptz;
begin
  if tg_op = 'UPDATE' then
    raise exception 'SHIFT_EXCEPTION_LOCKED: una excepción no se edita; bórrala y créala de nuevo'
      using errcode = '23514';
  end if;

  perform 1 from public.technicians t where t.id = new.technician_id for update;

  if exists (
    select 1 from public.shift_exceptions e
    where e.technician_id = new.technician_id and e.date = new.date
  ) then
    raise exception 'SHIFT_EXCEPTION_EXISTS: el técnico ya tiene una excepción el %', new.date
      using errcode = '23505';
  end if;

  if new.kind = 'extra' then
    if exists (
      select 1 from public.technician_shifts s
      where s.technician_id = new.technician_id
        and s.weekday = extract(isodow from new.date)::smallint
    ) then
      raise exception 'SHIFT_EXTRA_ON_SHIFT_DAY: el % ya tiene turno en la semana tipo', new.date
        using errcode = '23514';
    end if;
    -- El día del extra hoy es libre: con él quedaría un día libre menos.
    if public.shift_rest_days(new.technician_id, new.date) - 1 < 2 then
      raise exception 'SHIFT_REST_DAYS: el turno extra dejaría menos de 2 días libres esa semana'
        using errcode = '23514';
    end if;
  else
    v_day_start := new.date::timestamp at time zone 'Europe/Madrid';
    v_day_end := (new.date + 1)::timestamp at time zone 'Europe/Madrid';
    if exists (
      select 1 from public.work_orders wo
      where wo.technician_id = new.technician_id
        and wo.status in ('assigned', 'in_progress')
        and wo.scheduled_start is not null
        and wo.scheduled_start < v_day_end
        and coalesce(wo.scheduled_end, wo.scheduled_start + interval '1 hour') > v_day_start
    ) then
      raise exception 'SHIFT_OFF_HAS_ORDERS: el técnico tiene órdenes asignadas o en curso el %; reasígnalas antes', new.date
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

create trigger shift_exceptions_before_write
  before insert or update on public.shift_exceptions
  for each row execute function public.shift_exceptions_before_write();

-- Quitar un día libre (off) no puede dejar la semana con menos de 2 libres por los extras.
create function public.shift_exceptions_after_delete()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.kind = 'off' and old.date >= (now() at time zone 'Europe/Madrid')::date then
    perform 1 from public.technicians t where t.id = old.technician_id for update;
    if public.shift_rest_days(old.technician_id, old.date) < 2 then
      raise exception 'SHIFT_REST_DAYS: sin este día libre la semana tendría menos de 2 días libres'
        using errcode = '23514';
    end if;
  end if;
  return null;
end;
$$;

create trigger shift_exceptions_after_delete
  after delete on public.shift_exceptions
  for each row execute function public.shift_exceptions_after_delete();

-- ---------------------------------------------------------------------------
-- 4. Seguridad (DATABASE §5): admin lee y escribe (las RPC son INVOKER); técnico lee los suyos
-- ---------------------------------------------------------------------------
alter table public.technician_shifts enable row level security;
alter table public.shift_exceptions  enable row level security;

revoke all on public.technician_shifts, public.shift_exceptions from anon;
revoke truncate on public.technician_shifts, public.shift_exceptions from authenticated;
revoke update on public.shift_exceptions from authenticated;

create policy technician_shifts_select on public.technician_shifts
  for select to authenticated
  using ((select public.is_admin()) or technician_id = (select public.current_technician_id()));
create policy technician_shifts_insert_admin on public.technician_shifts
  for insert to authenticated with check ((select public.is_admin()));
create policy technician_shifts_update_admin on public.technician_shifts
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy technician_shifts_delete_admin on public.technician_shifts
  for delete to authenticated using ((select public.is_admin()));

create policy shift_exceptions_select on public.shift_exceptions
  for select to authenticated
  using ((select public.is_admin()) or technician_id = (select public.current_technician_id()));
create policy shift_exceptions_insert_admin on public.shift_exceptions
  for insert to authenticated
  with check ((select public.is_admin()) and created_by = (select auth.uid()));
create policy shift_exceptions_delete_admin on public.shift_exceptions
  for delete to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- 5. RPC (DATABASE §4)
-- ---------------------------------------------------------------------------
-- Reemplaza la semana tipo. p_days = [{"weekday": 1..7, "shift": "morning"|"afternoon"}].
create function public.set_technician_week(p_technician_id uuid, p_days jsonb)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_full_name text;
  v_shifts jsonb;
  v_old_days smallint[];
  v_removed smallint[];
  v_today date := (now() at time zone 'Europe/Madrid')::date;
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede editar turnos' using errcode = '42501';
  end if;

  if p_days is null or jsonb_typeof(p_days) <> 'array' or exists (
    select 1 from jsonb_array_elements(p_days) d
    where jsonb_typeof(d) <> 'object'
       or coalesce(d ->> 'weekday', '') !~ '^[1-7]$'
       or coalesce(d ->> 'shift', '') not in ('morning', 'afternoon')
  ) then
    raise exception 'SHIFT_INVALID: semana tipo no válida' using errcode = '23514';
  end if;

  select p.full_name into v_full_name
    from public.technicians t
    join public.profiles p on p.id = t.profile_id
   where t.id = p_technician_id
     for update of t;

  if v_full_name is null then
    raise exception 'El técnico % no existe', p_technician_id using errcode = 'P0002';
  end if;

  select coalesce(array_agg(s.weekday), '{}') into v_old_days
    from public.technician_shifts s
   where s.technician_id = p_technician_id;

  delete from public.technician_shifts where technician_id = p_technician_id;

  insert into public.technician_shifts (technician_id, weekday, shift)
  select p_technician_id, (d ->> 'weekday')::smallint, (d ->> 'shift')::public.shift_kind
  from jsonb_array_elements(p_days) d;

  -- Días que pasan a Libre: ninguna fecha de hoy en adelante con órdenes assigned/in_progress
  -- del técnico puede quedar sin turno (salvo que la cubra un extra). Decisión de Alicia (#63).
  v_removed := array(
    select unnest(v_old_days)
    except
    select s.weekday from public.technician_shifts s where s.technician_id = p_technician_id
  );

  if cardinality(v_removed) > 0 and exists (
    select 1
    from public.work_orders wo
    cross join lateral generate_series(
      greatest((wo.scheduled_start at time zone 'Europe/Madrid')::date, v_today)::timestamp,
      ((coalesce(wo.scheduled_end, wo.scheduled_start + interval '1 hour') - interval '1 microsecond')
        at time zone 'Europe/Madrid')::date::timestamp,
      interval '1 day'
    ) as g(d)
    where wo.technician_id = p_technician_id
      and wo.status in ('assigned', 'in_progress')
      and wo.scheduled_start is not null
      and extract(isodow from g.d)::smallint = any (v_removed)
      and public.technician_shift_on(p_technician_id, g.d::date) is null
  ) then
    raise exception 'SHIFT_OFF_HAS_ORDERS: el técnico tiene órdenes asignadas ese día; reasígnalas antes de dejarlo libre'
      using errcode = '23514';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('weekday', s.weekday, 'shift', s.shift) order by s.weekday), '[]'::jsonb)
    into v_shifts
    from public.technician_shifts s
   where s.technician_id = p_technician_id;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'update', 'technician', p_technician_id,
          jsonb_build_object('full_name', v_full_name, 'shifts', v_shifts));

  return v_full_name;
end;
$$;

-- Alta de una excepción. El motivo no se copia al registro (puede ser un dato de salud).
create function public.add_shift_exception(
  p_technician_id uuid,
  p_date date,
  p_kind public.shift_exception_kind,
  p_shift public.shift_kind,
  p_reason text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_full_name text;
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede editar turnos' using errcode = '42501';
  end if;

  select p.full_name into v_full_name
    from public.technicians t
    join public.profiles p on p.id = t.profile_id
   where t.id = p_technician_id
     for update of t;

  if v_full_name is null then
    raise exception 'El técnico % no existe', p_technician_id using errcode = 'P0002';
  end if;

  if p_date is null or p_kind is null or (p_kind = 'extra') <> (p_shift is not null) then
    raise exception 'SHIFT_INVALID: excepción no válida (un extra lleva turno; un libre, no)'
      using errcode = '23514';
  end if;

  insert into public.shift_exceptions (technician_id, date, kind, shift, reason, created_by)
  values (p_technician_id, p_date, p_kind, p_shift, nullif(btrim(p_reason), ''), auth.uid())
  returning id into v_id;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'update', 'technician', p_technician_id,
          jsonb_build_object('full_name', v_full_name, 'shift_exception',
            jsonb_build_object('op', 'add', 'date', p_date, 'kind', p_kind, 'shift', p_shift)));

  return v_id;
end;
$$;

-- Baja de una excepción (borrado físico: no son históricas; queda en activity_logs).
create function public.remove_shift_exception(p_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.shift_exceptions%rowtype;
  v_full_name text;
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede editar turnos' using errcode = '42501';
  end if;

  delete from public.shift_exceptions e where e.id = p_id returning e.* into v_row;

  if v_row.id is null then
    raise exception 'La excepción % no existe', p_id using errcode = 'P0002';
  end if;

  select p.full_name into v_full_name
    from public.technicians t
    join public.profiles p on p.id = t.profile_id
   where t.id = v_row.technician_id;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'update', 'technician', v_row.technician_id,
          jsonb_build_object('full_name', v_full_name, 'shift_exception',
            jsonb_build_object('op', 'remove', 'date', v_row.date, 'kind', v_row.kind, 'shift', v_row.shift)));

  return v_row.technician_id;
end;
$$;

revoke all on function public.shift_window(public.shift_kind) from public, anon;
revoke all on function public.technician_shift_on(uuid, date) from public, anon;
revoke all on function public.shift_rest_days(uuid, date) from public, anon;
revoke all on function public.set_technician_week(uuid, jsonb) from public, anon;
revoke all on function public.add_shift_exception(uuid, date, public.shift_exception_kind, public.shift_kind, text) from public, anon;
revoke all on function public.remove_shift_exception(uuid) from public, anon;
grant execute on function public.shift_window(public.shift_kind) to authenticated, service_role;
grant execute on function public.technician_shift_on(uuid, date) to authenticated, service_role;
grant execute on function public.shift_rest_days(uuid, date) to authenticated, service_role;
grant execute on function public.set_technician_week(uuid, jsonb) to authenticated;
grant execute on function public.add_shift_exception(uuid, date, public.shift_exception_kind, public.shift_kind, text) to authenticated;
grant execute on function public.remove_shift_exception(uuid) to authenticated;
