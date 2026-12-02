-- FLOW · Escrituras atómicas de órdenes de trabajo del admin (docs/DATABASE.md §4; Issue #21).
-- Cada función es una transacción: la orden y su registro en activity_logs (RN-04) o nada.
-- SECURITY INVOKER: la RLS sigue aplicando. Errores: 42501 (no admin), P0002 (orden inexistente).
-- Las transiciones de SPEC §4, RN-01, RN-03 y el historial (work_order_history) los aplican los
-- triggers de 20261201200110_business_rules.sql; aquí no se duplican.

create function public.create_work_order(
  p_client_id uuid,
  p_title text,
  p_description text,
  p_priority public.work_order_priority,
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

  insert into public.work_orders as wo (
    client_id, technician_id, title, description, priority, status,
    scheduled_start, scheduled_end, created_by
  ) values (
    p_client_id,
    p_technician_id,
    p_title,
    p_description,
    coalesce(p_priority, 'medium'),
    case when p_technician_id is null then 'pending' else 'assigned' end::public.work_order_status,
    p_scheduled_start,
    p_scheduled_end,
    auth.uid()
  )
  returning wo.id, wo.code into v_id, v_code;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(), 'create', 'work_order', v_id,
    jsonb_build_object('code', v_code, 'title', p_title, 'technician_id', p_technician_id)
  );

  return query select v_id, v_code;
end;
$$;

create function public.update_work_order(
  p_id uuid,
  p_title text,
  p_description text,
  p_priority public.work_order_priority,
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

-- Con técnico: asignar (pending → assigned) o reasignar (assigned → assigned).
-- Sin técnico (null): desasignar (assigned → pending).
create function public.assign_work_order(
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

create function public.cancel_work_order(p_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old public.work_orders%rowtype;
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede cancelar órdenes'
      using errcode = '42501';
  end if;

  select * into v_old from public.work_orders wo where wo.id = p_id for update;
  if not found then
    raise exception 'La orden % no existe', p_id using errcode = 'P0002';
  end if;

  update public.work_orders wo set status = 'cancelled' where wo.id = p_id;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(), 'cancel', 'work_order', p_id,
    jsonb_build_object('code', v_old.code, 'from_status', v_old.status)
  );

  return v_old.code;
end;
$$;

revoke all on function public.create_work_order(
  uuid, text, text, public.work_order_priority, timestamptz, timestamptz, uuid
) from public, anon;
revoke all on function public.update_work_order(
  uuid, text, text, public.work_order_priority, timestamptz, timestamptz
) from public, anon;
revoke all on function public.assign_work_order(uuid, uuid) from public, anon;
revoke all on function public.cancel_work_order(uuid) from public, anon;

grant execute on function public.create_work_order(
  uuid, text, text, public.work_order_priority, timestamptz, timestamptz, uuid
) to authenticated;
grant execute on function public.update_work_order(
  uuid, text, text, public.work_order_priority, timestamptz, timestamptz
) to authenticated;
grant execute on function public.assign_work_order(uuid, uuid) to authenticated;
grant execute on function public.cancel_work_order(uuid) to authenticated;
