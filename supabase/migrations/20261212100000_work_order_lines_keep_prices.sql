-- #49 (decisión de Alicia, 12-dic): al editar las líneas de una ORDEN se conservan
-- los precios congelados de las líneas que ya existían (RN-08).
--
-- set_work_order_lines(p_id, p_lines) mantiene firma, contrato (devuelve el código),
-- log y errores. Cada elemento de p_lines admite un `id` opcional:
--   · `id` de una línea actual de ESA orden y mismo `service_id` → se conserva la fila
--     (id, description, unit_price_cents, vat_rate y created_at); solo cambian
--     quantity y position. Vale aunque el servicio esté ahora desactivado.
--   · sin `id`, `id` ajeno a la orden, `id` repetido o servicio cambiado → línea nueva
--     con el precio actual del catálogo (servicio activo; si no, SERVICE_INACTIVE).
--   · las líneas actuales que no vienen se eliminan.
-- No hay política UPDATE en work_order_lines (solo SELECT/INSERT/DELETE): las líneas
-- conservadas se borran y se reinsertan con su mismo id y created_at, en la misma
-- transacción. Los triggers de #56 siguen actuando (orden no completed/cancelled).
-- save_quote no cambia.

create or replace function public.set_work_order_lines(p_id uuid, p_lines jsonb)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old public.work_orders%rowtype;
  v_existing jsonb;
  v_used uuid[] := '{}';
  v_new jsonb := '[]'::jsonb;
  v_elem jsonb;
  v_pos smallint := 0;
  v_line_id uuid;
  v_service_id uuid;
  v_prev jsonb;
  v_service public.services%rowtype;
  v_qty numeric;
  v_lines jsonb;
begin
  if not public.is_admin() then
    raise exception 'RN-07: solo un administrador gestiona líneas de servicio' using errcode = '42501';
  end if;

  select * into v_old from public.work_orders wo where wo.id = p_id for update;
  if not found then
    raise exception 'La orden % no existe', p_id using errcode = 'P0002';
  end if;
  if v_old.status in ('completed', 'cancelled') then
    raise exception 'SPEC §4: la orden está % y no se puede modificar', v_old.status
      using errcode = '23514';
  end if;

  if p_lines is not null and jsonb_typeof(p_lines) <> 'array' then
    raise exception 'Las líneas deben ser un array' using errcode = '23514';
  end if;

  -- Líneas actuales de la orden, por id.
  select coalesce(jsonb_object_agg(wl.id::text, to_jsonb(wl)), '{}'::jsonb)
    into v_existing
  from public.work_order_lines wl
  where wl.work_order_id = p_id;

  for v_elem in select e from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as e loop
    v_qty := (v_elem ->> 'quantity')::numeric;
    if v_qty is null or v_qty <= 0 then
      raise exception 'La cantidad debe ser mayor que 0' using errcode = '23514';
    end if;
    v_service_id := (v_elem ->> 'service_id')::uuid;
    v_line_id := nullif(v_elem ->> 'id', '')::uuid;
    v_prev := case when v_line_id is null then null else v_existing -> v_line_id::text end;
    v_pos := v_pos + 1;

    if v_prev is not null
       and (v_prev ->> 'service_id')::uuid = v_service_id
       and not (v_line_id = any (v_used)) then
      -- Línea conservada: precio, IVA y nombre congelados (RN-08).
      v_used := v_used || v_line_id;
      v_new := v_new || jsonb_build_array(jsonb_build_object(
        'id', v_line_id,
        'service_id', v_service_id,
        'description', v_prev ->> 'description',
        'quantity', v_qty,
        'unit_price_cents', (v_prev ->> 'unit_price_cents')::integer,
        'vat_rate', (v_prev ->> 'vat_rate')::numeric,
        'position', v_pos,
        'created_at', v_prev ->> 'created_at'
      ));
    else
      -- Línea nueva: copia del catálogo actual.
      select * into v_service from public.services s where s.id = v_service_id;
      if not found then
        raise exception 'El servicio % no existe', v_elem ->> 'service_id' using errcode = 'P0002';
      end if;
      if not v_service.is_active then
        raise exception 'SERVICE_INACTIVE: el servicio % está desactivado', v_service.name
          using errcode = '23514';
      end if;
      v_new := v_new || jsonb_build_array(jsonb_build_object(
        'id', gen_random_uuid(),
        'service_id', v_service.id,
        'description', v_service.name,
        'quantity', v_qty,
        'unit_price_cents', v_service.unit_price_cents,
        'vat_rate', v_service.vat_rate,
        'position', v_pos,
        'created_at', now()
      ));
    end if;
  end loop;

  delete from public.work_order_lines wl where wl.work_order_id = p_id;

  insert into public.work_order_lines
    (id, work_order_id, service_id, description, quantity, unit_price_cents, vat_rate, position, created_at)
  select l.id, p_id, l.service_id, l.description, l.quantity, l.unit_price_cents, l.vat_rate, l.position, l.created_at
  from jsonb_to_recordset(v_new) as l(
    id uuid, service_id uuid, description text, quantity numeric, unit_price_cents integer,
    vat_rate numeric, "position" smallint, created_at timestamptz
  );

  select coalesce(
           jsonb_agg(jsonb_build_object('service_id', wl.service_id, 'description', wl.description,
                                        'quantity', wl.quantity) order by wl.position),
           '[]'::jsonb)
    into v_lines
  from public.work_order_lines wl
  where wl.work_order_id = p_id;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(), 'update', 'work_order', p_id,
    jsonb_build_object('code', v_old.code, 'lines', v_lines)
  );

  return v_old.code;
end;
$$;
