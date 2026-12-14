-- FlowFix · Asignación por turno (Issue #64; SPEC F-OT-2, RN-09; DATABASE §4).
-- Una orden solo se asigna a un técnico si:
--   · cada día que abarca tiene turno (semana tipo + excepciones), el inicio cae dentro del
--     turno del primer día y el fin dentro del turno del último (SHIFT_OUTSIDE);
--   · con ella no supera 40 h de órdenes en la semana ISO (lunes a domingo, Europe/Madrid).
--     Cuentan las órdenes assigned/in_progress/completed; las horas son la intersección con
--     los turnos; una orden sin fin cuenta 1 h en la semana de su inicio (SHIFT_WEEK_HOURS);
--   · cada semana que abarca conserva 2 días libres (SHIFT_REST_DAYS).
-- Una orden sin fecha programada no se puede asignar (SHIFT_OUTSIDE).
-- check_assignment bloquea la fila del técnico (FOR UPDATE, la misma que los triggers de
-- turnos) para que dos asignaciones simultáneas no superen el límite. La llaman las RPC del
-- admin y un trigger BEFORE en work_orders (escrituras directas, también service_role).
-- El trigger solo comprueba cuando cambia la asignación o la franja (no al iniciar/completar).

-- Acceso: las funciones de cálculo y check_assignment solo responden a un admin o a contextos
-- sin usuario (service_role, postgres: seed, migraciones). Un usuario autenticado que no es
-- admin recibe 42501. El trigger no llega a llamarlas cuando un técnico inicia o completa su
-- orden (no cambia asignación ni franja).

-- ---------------------------------------------------------------------------
-- 1. Funciones de cálculo (sin bloqueos)
-- ---------------------------------------------------------------------------
create function public.assert_assignment_access()
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede consultar la asignación por turno'
      using errcode = '42501';
  end if;
end;
$$;

-- Turnos del técnico entre dos fechas (ambas incluidas), como intervalos absolutos.
create function public.technician_shift_intervals(p_technician_id uuid, p_from date, p_to date)
returns table (day date, starts_at timestamptz, ends_at timestamptz)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  perform public.assert_assignment_access();
  return query
  select x.d,
         (x.d + w.start_time) at time zone 'Europe/Madrid',
         (x.d + w.end_time) at time zone 'Europe/Madrid'
  from (
    select g.d::date as d, public.technician_shift_on(p_technician_id, g.d::date) as s
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as g(d)
  ) x
  cross join lateral public.shift_window(x.s) w
  where x.s is not null;
end;
$$;

-- Horas de órdenes del técnico en la semana que empieza el lunes p_monday, sin p_exclude_order
-- y sumando, si se indica, una orden candidata [p_start, p_end).
create function public.technician_week_hours(
  p_technician_id uuid,
  p_monday date,
  p_exclude_order uuid default null,
  p_start timestamptz default null,
  p_end timestamptz default null
)
returns numeric
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  perform public.assert_assignment_access();
  return (
  with sh as (
    select * from public.technician_shift_intervals(p_technician_id, p_monday, p_monday + 6)
  ),
  o as (
    select wo.scheduled_start as s, wo.scheduled_end as e
    from public.work_orders wo
    where wo.technician_id = p_technician_id
      and wo.status in ('assigned', 'in_progress', 'completed')
      and wo.scheduled_start is not null
      and (p_exclude_order is null or wo.id <> p_exclude_order)
      and wo.scheduled_start < (p_monday + 7)::timestamp at time zone 'Europe/Madrid'
      and coalesce(wo.scheduled_end, wo.scheduled_start + interval '1 hour')
          > p_monday::timestamp at time zone 'Europe/Madrid'
    union all
    select p_start, p_end where p_start is not null
  )
  select
    coalesce((
      select sum(extract(epoch from (least(o.e, sh.ends_at) - greatest(o.s, sh.starts_at))))
      from o join sh on o.e is not null and o.s < sh.ends_at and o.e > sh.starts_at
    ), 0) / 3600
    + coalesce((
      select count(*)
      from o
      where o.e is null
        and (o.s at time zone 'Europe/Madrid')::date between p_monday and p_monday + 6
    ), 0)
  );
end;
$$;

-- Motivo por el que la orden [p_start, p_end) no se puede asignar al técnico (NULL = asignable).
-- Devuelve el texto con su prefijo (SHIFT_OUTSIDE, SHIFT_WEEK_HOURS, SHIFT_REST_DAYS).
create function public.assignment_problem(
  p_technician_id uuid,
  p_start timestamptz,
  p_end timestamptz,
  p_exclude_order uuid default null
)
returns text
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_end    timestamptz;
  v_first  date;
  v_last   date;
  v_day    date;
  v_monday date;
  v_shift  public.shift_kind;
  v_win    record;
  v_local  timestamp;
  v_hours  numeric;
begin
  perform public.assert_assignment_access();

  if p_start is null then
    return 'SHIFT_OUTSIDE: la orden no tiene fecha programada; prográmala antes de asignar un técnico';
  end if;

  v_end := coalesce(p_end, p_start + interval '1 hour');
  v_first := (p_start at time zone 'Europe/Madrid')::date;
  v_last := ((v_end - interval '1 microsecond') at time zone 'Europe/Madrid')::date;

  -- Cada día que abarca debe tener turno.
  for v_day in
    select g.d::date from generate_series(v_first::timestamp, v_last::timestamp, interval '1 day') as g(d)
  loop
    if public.technician_shift_on(p_technician_id, v_day) is null then
      return format('SHIFT_OUTSIDE: el técnico no tiene turno el %s', to_char(v_day, 'DD/MM/YYYY'));
    end if;
  end loop;

  -- Inicio dentro del turno del primer día.
  v_shift := public.technician_shift_on(p_technician_id, v_first);
  select * into v_win from public.shift_window(v_shift);
  v_local := p_start at time zone 'Europe/Madrid';
  if v_local::time < v_win.start_time or v_local::time >= v_win.end_time then
    return format('SHIFT_OUTSIDE: el inicio queda fuera de su turno (%s–%s) el %s',
      to_char(v_win.start_time, 'HH24:MI'), to_char(v_win.end_time, 'HH24:MI'), to_char(v_first, 'DD/MM/YYYY'));
  end if;

  -- Fin dentro del turno del último día (una orden sin fin solo exige el inicio).
  if p_end is not null then
    v_shift := public.technician_shift_on(p_technician_id, v_last);
    select * into v_win from public.shift_window(v_shift);
    v_local := p_end at time zone 'Europe/Madrid';
    if v_local::date <> v_last or v_local::time <= v_win.start_time or v_local::time > v_win.end_time then
      return format('SHIFT_OUTSIDE: el fin queda fuera de su turno (%s–%s) el %s',
        to_char(v_win.start_time, 'HH24:MI'), to_char(v_win.end_time, 'HH24:MI'), to_char(v_last, 'DD/MM/YYYY'));
    end if;
  end if;

  -- Por cada semana ISO que abarca: 2 días libres y como máximo 40 h.
  for v_monday in
    select g.d::date
    from generate_series(
      (v_first - (extract(isodow from v_first)::integer - 1))::timestamp,
      v_last::timestamp,
      interval '7 days'
    ) as g(d)
  loop
    if public.shift_rest_days(p_technician_id, v_monday) < 2 then
      return format('SHIFT_REST_DAYS: la semana del %s el técnico tendría menos de 2 días libres',
        to_char(v_monday, 'DD/MM/YYYY'));
    end if;
    v_hours := public.technician_week_hours(p_technician_id, v_monday, p_exclude_order, p_start, p_end);
    if v_hours > 40 then
      return format('SHIFT_WEEK_HOURS: con esta orden sumaría %s h la semana del %s (máximo 40 h)',
        trim(to_char(v_hours, 'FM990.0')), to_char(v_monday, 'DD/MM/YYYY'));
    end if;
  end loop;

  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Comprobación con bloqueo y selector (DATABASE §4)
-- ---------------------------------------------------------------------------
create function public.check_assignment(
  p_technician_id uuid,
  p_start timestamptz,
  p_end timestamptz,
  p_exclude_order uuid
)
returns void
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_problem text;
begin
  perform public.assert_assignment_access();

  if p_technician_id is null then
    return;
  end if;

  -- Serializa las asignaciones del mismo técnico (y los cambios de sus turnos).
  perform 1 from public.technicians t where t.id = p_technician_id for update;

  -- Sentencia nueva tras el bloqueo: ve lo que otra transacción acabe de confirmar.
  v_problem := public.assignment_problem(p_technician_id, p_start, p_end, p_exclude_order);
  if v_problem is not null then
    raise exception '%', v_problem using errcode = '23514';
  end if;
end;
$$;

-- Técnicos activos a los que se puede asignar la franja (fuente del selector de F-OT-2).
-- week_hours = horas que ya tiene en la semana del inicio (sin la orden p_exclude_order).
-- p_exclude_order (opcional) evita contar dos veces la orden que se edita o reasigna.
create function public.assignable_technicians(
  p_start timestamptz,
  p_end timestamptz,
  p_exclude_order uuid default null
)
returns table (id uuid, full_name text, week_hours numeric)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_first date;
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede asignar órdenes' using errcode = '42501';
  end if;

  if p_start is null then
    return;
  end if;

  v_first := (p_start at time zone 'Europe/Madrid')::date;

  return query
    select t.id, p.full_name,
           round(public.technician_week_hours(
             t.id, v_first - (extract(isodow from v_first)::integer - 1), p_exclude_order), 1)
    from public.technicians t
    join public.profiles p on p.id = t.profile_id
    where t.is_active and p.is_active
      and public.assignment_problem(t.id, p_start, p_end, p_exclude_order) is null
    order by p.full_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Trigger BEFORE en work_orders (escrituras directas)
-- ---------------------------------------------------------------------------
-- Nombre posterior a work_orders_before_write (orden alfabético): RN-01 y las transiciones
-- se validan antes.
create function public.work_orders_check_assignment()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.technician_id is null or new.status not in ('assigned', 'in_progress') then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and new.technician_id is not distinct from old.technician_id
     and new.scheduled_start is not distinct from old.scheduled_start
     and new.scheduled_end is not distinct from old.scheduled_end
     and old.status <> 'pending' then
    return new;
  end if;

  perform public.check_assignment(new.technician_id, new.scheduled_start, new.scheduled_end, new.id);
  return new;
end;
$$;

create trigger work_orders_check_assignment
  before insert or update on public.work_orders
  for each row execute function public.work_orders_check_assignment();

-- ---------------------------------------------------------------------------
-- 4. RPC del admin: comprueban antes de escribir (mensaje claro y bloqueo temprano)
-- ---------------------------------------------------------------------------
create or replace function public.create_work_order(
  p_client_id uuid,
  p_title text,
  p_description text,
  p_priority public.work_order_priority,
  p_type public.work_order_type,
  p_scheduled_start timestamptz,
  p_scheduled_end timestamptz,
  p_technician_id uuid
)
returns table (id uuid, code text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_code text;
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede crear órdenes'
      using errcode = '42501';
  end if;

  -- RN-01 antes que RN-09: un técnico inactivo da su propio error, no el de turno.
  if p_technician_id is not null and not exists (
       select 1
       from public.technicians t
       join public.profiles p on p.id = t.profile_id
       where t.id = p_technician_id and t.is_active and p.is_active
     ) then
    raise exception 'RN-01: el técnico no existe o está desactivado' using errcode = '23514';
  end if;

  -- RN-09: técnico con turno que cubre la franja y dentro de los límites.
  perform public.check_assignment(p_technician_id, p_scheduled_start, p_scheduled_end, null);

  -- type es NOT NULL: sin tipo, el INSERT falla con 23502.
  insert into public.work_orders as wo (
    client_id, technician_id, title, description, priority, type, status,
    scheduled_start, scheduled_end, created_by
  ) values (
    p_client_id,
    p_technician_id,
    p_title,
    p_description,
    coalesce(p_priority, 'medium'),
    p_type,
    case when p_technician_id is null then 'pending' else 'assigned' end::public.work_order_status,
    p_scheduled_start,
    p_scheduled_end,
    auth.uid()
  )
  returning wo.id, wo.code into v_id, v_code;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(), 'create', 'work_order', v_id,
    jsonb_build_object('code', v_code, 'title', p_title, 'type', p_type, 'technician_id', p_technician_id)
  );

  return query select v_id, v_code;
end;
$$;

create or replace function public.update_work_order(
  p_id uuid,
  p_title text,
  p_description text,
  p_priority public.work_order_priority,
  p_type public.work_order_type,
  p_scheduled_start timestamptz,
  p_scheduled_end timestamptz
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old public.work_orders%rowtype;
  v_changes jsonb := '{}'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede editar órdenes'
      using errcode = '42501';
  end if;

  select * into v_old from public.work_orders wo where wo.id = p_id for update;
  if not found then
    raise exception 'La orden % no existe', p_id using errcode = 'P0002';
  end if;

  -- RN-09: si tiene técnico y cambia la franja, la nueva debe caber en su turno.
  if v_old.technician_id is not null
     and v_old.status in ('assigned', 'in_progress')
     and (p_scheduled_start is distinct from v_old.scheduled_start
          or p_scheduled_end is distinct from v_old.scheduled_end) then
    perform public.check_assignment(v_old.technician_id, p_scheduled_start, p_scheduled_end, p_id);
  end if;

  -- El trigger rechaza la edición de órdenes completed/cancelled (SPEC §4) y RN-03 lo aplica el CHECK.
  update public.work_orders wo
     set title = p_title,
         description = p_description,
         priority = p_priority,
         type = p_type,
         scheduled_start = p_scheduled_start,
         scheduled_end = p_scheduled_end
   where wo.id = p_id;

  if p_title is distinct from v_old.title then
    v_changes := v_changes || jsonb_build_object('title', p_title);
  end if;
  if p_description is distinct from v_old.description then
    v_changes := v_changes || jsonb_build_object('description', p_description);
  end if;
  if p_priority is distinct from v_old.priority then
    v_changes := v_changes || jsonb_build_object('priority', p_priority);
  end if;
  if p_type is distinct from v_old.type then
    v_changes := v_changes || jsonb_build_object('type', p_type);
  end if;
  if p_scheduled_start is distinct from v_old.scheduled_start then
    v_changes := v_changes || jsonb_build_object('scheduled_start', p_scheduled_start);
  end if;
  if p_scheduled_end is distinct from v_old.scheduled_end then
    v_changes := v_changes || jsonb_build_object('scheduled_end', p_scheduled_end);
  end if;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'update', 'work_order', p_id, jsonb_build_object('code', v_old.code) || v_changes);

  return v_old.code;
end;
$$;

create or replace function public.assign_work_order(
  p_id uuid,
  p_technician_id uuid
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old public.work_orders%rowtype;
  v_to public.work_order_status :=
    case when p_technician_id is null then 'pending' else 'assigned' end;
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede asignar órdenes'
      using errcode = '42501';
  end if;

  select * into v_old from public.work_orders wo where wo.id = p_id for update;
  if not found then
    raise exception 'La orden % no existe', p_id using errcode = 'P0002';
  end if;

  -- Sin cambio real no se escribe nada (evita registros vacíos en activity_logs).
  if v_old.status = v_to and v_old.technician_id is not distinct from p_technician_id then
    raise exception 'ASSIGN_NOOP: la orden ya tiene esa asignación' using errcode = '23514';
  end if;

  -- RN-01 antes que RN-09: un técnico inactivo da su propio error, no el de turno.
  if p_technician_id is not null and not exists (
       select 1
       from public.technicians t
       join public.profiles p on p.id = t.profile_id
       where t.id = p_technician_id and t.is_active and p.is_active
     ) then
    raise exception 'RN-01: el técnico no existe o está desactivado' using errcode = '23514';
  end if;

  -- RN-09: el técnico nuevo debe tener turno en la franja de la orden.
  perform public.check_assignment(p_technician_id, v_old.scheduled_start, v_old.scheduled_end, p_id);

  update public.work_orders wo
     set technician_id = p_technician_id,
         status = v_to
   where wo.id = p_id;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(), 'assign', 'work_order', p_id,
    jsonb_build_object(
      'code', v_old.code,
      'from_technician_id', v_old.technician_id,
      'to_technician_id', p_technician_id
    )
  );

  return v_old.code;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Permisos
-- ---------------------------------------------------------------------------
-- authenticated conserva EXECUTE porque las RPC y el trigger son security invoker; el filtro
-- de rol lo hace assert_assignment_access (42501 para no-admin).
revoke all on function public.assert_assignment_access() from public, anon;
grant execute on function public.assert_assignment_access() to authenticated, service_role;
revoke all on function public.technician_shift_intervals(uuid, date, date) from public, anon;
revoke all on function public.technician_week_hours(uuid, date, uuid, timestamptz, timestamptz) from public, anon;
revoke all on function public.assignment_problem(uuid, timestamptz, timestamptz, uuid) from public, anon;
revoke all on function public.check_assignment(uuid, timestamptz, timestamptz, uuid) from public, anon;
revoke all on function public.assignable_technicians(timestamptz, timestamptz, uuid) from public, anon;
grant execute on function public.technician_shift_intervals(uuid, date, date) to authenticated, service_role;
grant execute on function public.technician_week_hours(uuid, date, uuid, timestamptz, timestamptz) to authenticated, service_role;
grant execute on function public.assignment_problem(uuid, timestamptz, timestamptz, uuid) to authenticated, service_role;
grant execute on function public.check_assignment(uuid, timestamptz, timestamptz, uuid) to authenticated, service_role;
grant execute on function public.assignable_technicians(timestamptz, timestamptz, uuid) to authenticated;
