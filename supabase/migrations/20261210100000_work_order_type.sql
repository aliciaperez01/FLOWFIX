-- FlowFix · Tipo de orden de trabajo (docs/DATABASE.md §2, §3 y §4; Issue #53).
-- 1. Enum work_order_type y columna work_orders.type NOT NULL sin default
--    (las órdenes existentes quedan como 'other').
-- 2. create_work_order y update_work_order reciben p_type. Cambia la firma, así que
--    se borran las versiones anteriores (si no, quedaría una sobrecarga sin tipo).
-- 3. work_orders_before_write: el técnico tampoco puede cambiar el tipo (RN-05).
--    Mismo cuerpo que en 20261201200110_business_rules.sql más la columna type.

create type public.work_order_type as enum (
  'plumbing', 'electrical', 'hvac', 'telecom', 'locksmith', 'maintenance', 'other'
);

alter table public.work_orders
  add column type public.work_order_type not null default 'other';
alter table public.work_orders
  alter column type drop default;

-- ---------------------------------------------------------------------------
-- RN-05: columnas que el técnico no puede tocar (ahora también type)
-- ---------------------------------------------------------------------------
create or replace function public.work_orders_before_write()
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
       or new.type            is distinct from old.type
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

-- ---------------------------------------------------------------------------
-- RPC del admin con p_type (DATABASE §4)
-- ---------------------------------------------------------------------------
drop function public.create_work_order(
  uuid, text, text, public.work_order_priority, timestamptz, timestamptz, uuid
);
drop function public.update_work_order(
  uuid, text, text, public.work_order_priority, timestamptz, timestamptz
);

create function public.create_work_order(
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

create function public.update_work_order(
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

revoke all on function public.create_work_order(
  uuid, text, text, public.work_order_priority, public.work_order_type, timestamptz, timestamptz, uuid
) from public, anon;
revoke all on function public.update_work_order(
  uuid, text, text, public.work_order_priority, public.work_order_type, timestamptz, timestamptz
) from public, anon;

grant execute on function public.create_work_order(
  uuid, text, text, public.work_order_priority, public.work_order_type, timestamptz, timestamptz, uuid
) to authenticated;
grant execute on function public.update_work_order(
  uuid, text, text, public.work_order_priority, public.work_order_type, timestamptz, timestamptz
) to authenticated;
