-- FlowFix · Servicios, presupuestos y líneas de servicio (docs/DATABASE.md §2–§6; SPEC §3.8,
-- RN-07 y RN-08; Issue #49).
-- 1. Enum quote_status y tablas services, quotes, quote_lines y work_order_lines.
-- 2. activity_logs admite entity_type service/quote y action send/accept/reject.
-- 3. RLS: solo el admin lee y escribe (el técnico no ve ninguna fila, RN-07). Sin DELETE salvo
--    en las líneas (se reemplazan enteras). Escrituras de la aplicación vía RPC.
-- 4. RPC SECURITY INVOKER, search_path = '': 42501 (no admin), P0002 (no existe),
--    23514 (regla de negocio). Registro en activity_logs en la misma transacción.
-- Importes en céntimos enteros. Base de línea = round(quantity × unit_price_cents).

-- ---------------------------------------------------------------------------
-- 1. Tipos y tablas
-- ---------------------------------------------------------------------------
create type public.quote_status as enum ('draft', 'sent', 'accepted', 'rejected');

create table public.services (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (length(trim(name)) > 0),
  description      text,
  unit_price_cents integer not null check (unit_price_cents >= 0),
  vat_rate         numeric(5,2) not null default 21 check (vat_rate between 0 and 100),
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create sequence public.quote_code_seq;

create table public.quotes (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique
                default ('PRE-' || lpad(nextval('public.quote_code_seq')::text, 4, '0')),
  client_id     uuid not null references public.clients (id) on delete restrict,
  status        public.quote_status not null default 'draft',
  notes         text,
  work_order_id uuid unique references public.work_orders (id) on delete restrict,
  created_by    uuid not null references public.profiles (id) on delete restrict,
  sent_at       timestamptz,
  decided_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint quotes_accepted_has_order
    check ((status = 'accepted') = (work_order_id is not null)),
  constraint quotes_decided_at
    check (status not in ('accepted', 'rejected') or decided_at is not null)
);

alter sequence public.quote_code_seq owned by public.quotes.code;

create table public.quote_lines (
  id               uuid primary key default gen_random_uuid(),
  quote_id         uuid not null references public.quotes (id) on delete cascade,
  service_id       uuid not null references public.services (id) on delete restrict,
  description      text not null,
  quantity         numeric(10,2) not null check (quantity > 0),
  unit_price_cents integer not null check (unit_price_cents >= 0),
  vat_rate         numeric(5,2) not null check (vat_rate between 0 and 100),
  position         smallint not null,
  created_at       timestamptz not null default now()
);

create table public.work_order_lines (
  id               uuid primary key default gen_random_uuid(),
  work_order_id    uuid not null references public.work_orders (id) on delete cascade,
  service_id       uuid not null references public.services (id) on delete restrict,
  description      text not null,
  quantity         numeric(10,2) not null check (quantity > 0),
  unit_price_cents integer not null check (unit_price_cents >= 0),
  vat_rate         numeric(5,2) not null check (vat_rate between 0 and 100),
  position         smallint not null,
  created_at       timestamptz not null default now()
);

create trigger services_set_updated_at before update on public.services
  for each row execute function public.set_updated_at();
create trigger quotes_set_updated_at before update on public.quotes
  for each row execute function public.set_updated_at();

-- Índices (DATABASE §6)
create index quotes_status_created_idx on public.quotes (status, created_at);
create index quotes_client_idx on public.quotes (client_id);
create index quote_lines_quote_position_idx on public.quote_lines (quote_id, position);
create index work_order_lines_order_position_idx on public.work_order_lines (work_order_id, position);
create index work_orders_completed_at_idx on public.work_orders (completed_at)
  where status = 'completed';

-- ---------------------------------------------------------------------------
-- 2. activity_logs: nuevas entidades y acciones
-- ---------------------------------------------------------------------------
alter table public.activity_logs drop constraint activity_logs_entity_type_check;
alter table public.activity_logs
  add constraint activity_logs_entity_type_check
  check (entity_type in ('client', 'technician', 'work_order', 'profile', 'service', 'quote'));

alter table public.activity_logs drop constraint activity_logs_action_check;
alter table public.activity_logs
  add constraint activity_logs_action_check
  check (action in (
    'create', 'update', 'deactivate', 'activate', 'assign', 'status_change', 'cancel',
    'send', 'accept', 'reject'
  ));

-- ---------------------------------------------------------------------------
-- 3. Seguridad (DATABASE §5; RN-07)
-- ---------------------------------------------------------------------------
alter table public.services         enable row level security;
alter table public.quotes           enable row level security;
alter table public.quote_lines      enable row level security;
alter table public.work_order_lines enable row level security;

revoke all on public.services, public.quotes, public.quote_lines, public.work_order_lines from anon;
revoke truncate on public.services, public.quotes, public.quote_lines, public.work_order_lines
  from authenticated;
-- Sin borrado físico de servicios ni presupuestos (bajas lógicas y estados finales).
revoke delete on public.services, public.quotes from authenticated;
revoke all on sequence public.quote_code_seq from anon;

create policy services_select_admin on public.services
  for select to authenticated using ((select public.is_admin()));
create policy services_insert_admin on public.services
  for insert to authenticated with check ((select public.is_admin()));
create policy services_update_admin on public.services
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy quotes_select_admin on public.quotes
  for select to authenticated using ((select public.is_admin()));
create policy quotes_insert_admin on public.quotes
  for insert to authenticated
  with check ((select public.is_admin()) and created_by = (select auth.uid()));
create policy quotes_update_admin on public.quotes
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy quote_lines_select_admin on public.quote_lines
  for select to authenticated using ((select public.is_admin()));
create policy quote_lines_insert_admin on public.quote_lines
  for insert to authenticated with check ((select public.is_admin()));
create policy quote_lines_delete_admin on public.quote_lines
  for delete to authenticated using ((select public.is_admin()));

create policy work_order_lines_select_admin on public.work_order_lines
  for select to authenticated using ((select public.is_admin()));
create policy work_order_lines_insert_admin on public.work_order_lines
  for insert to authenticated with check ((select public.is_admin()));
create policy work_order_lines_delete_admin on public.work_order_lines
  for delete to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- 4. Funciones
-- ---------------------------------------------------------------------------

-- Auxiliar: valida las líneas [{service_id, quantity}] y devuelve la copia congelada del
-- servicio (RN-08). Servicio inexistente → P0002; desactivado o cantidad ≤ 0 → 23514.
create function public.billing_lines_from_json(p_lines jsonb)
returns table (
  service_id uuid,
  description text,
  quantity numeric,
  unit_price_cents integer,
  vat_rate numeric,
  "position" smallint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_elem jsonb;
  v_pos smallint := 0;
  v_service public.services%rowtype;
  v_qty numeric;
begin
  if not public.is_admin() then
    raise exception 'RN-07: solo un administrador gestiona líneas de servicio'
      using errcode = '42501';
  end if;

  if p_lines is null then
    return;
  end if;
  if jsonb_typeof(p_lines) <> 'array' then
    raise exception 'Las líneas deben ser un array' using errcode = '23514';
  end if;

  for v_elem in select e from jsonb_array_elements(p_lines) as e loop
    select * into v_service from public.services s where s.id = (v_elem ->> 'service_id')::uuid;
    if not found then
      raise exception 'El servicio % no existe', v_elem ->> 'service_id' using errcode = 'P0002';
    end if;
    if not v_service.is_active then
      raise exception 'SERVICE_INACTIVE: el servicio % está desactivado', v_service.name
        using errcode = '23514';
    end if;
    v_qty := (v_elem ->> 'quantity')::numeric;
    if v_qty is null or v_qty <= 0 then
      raise exception 'La cantidad debe ser mayor que 0' using errcode = '23514';
    end if;

    v_pos := v_pos + 1;
    service_id := v_service.id;
    description := v_service.name;
    quantity := v_qty;
    unit_price_cents := v_service.unit_price_cents;
    vat_rate := v_service.vat_rate;
    "position" := v_pos;
    return next;
  end loop;
end;
$$;

-- Servicios ------------------------------------------------------------------
create function public.create_service(
  p_name text,
  p_description text,
  p_unit_price_cents integer,
  p_vat_rate numeric
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'RN-07: solo un administrador puede crear servicios' using errcode = '42501';
  end if;

  insert into public.services as s (name, description, unit_price_cents, vat_rate)
  values (p_name, p_description, p_unit_price_cents, coalesce(p_vat_rate, 21))
  returning s.id into v_id;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(), 'create', 'service', v_id,
    jsonb_build_object('name', p_name, 'unit_price_cents', p_unit_price_cents,
                       'vat_rate', coalesce(p_vat_rate, 21))
  );

  return v_id;
end;
$$;

create function public.update_service(
  p_id uuid,
  p_name text,
  p_description text,
  p_unit_price_cents integer,
  p_vat_rate numeric
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old public.services%rowtype;
  v_changes jsonb := '{}'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'RN-07: solo un administrador puede editar servicios' using errcode = '42501';
  end if;

  select * into v_old from public.services s where s.id = p_id for update;
  if not found then
    raise exception 'El servicio % no existe', p_id using errcode = 'P0002';
  end if;

  -- RN-08: las líneas existentes conservan su copia; aquí no se tocan.
  update public.services s
     set name = p_name,
         description = p_description,
         unit_price_cents = p_unit_price_cents,
         vat_rate = coalesce(p_vat_rate, 21)
   where s.id = p_id;

  if p_name is distinct from v_old.name then
    v_changes := v_changes || jsonb_build_object('name', p_name);
  end if;
  if p_description is distinct from v_old.description then
    v_changes := v_changes || jsonb_build_object('description', p_description);
  end if;
  if p_unit_price_cents is distinct from v_old.unit_price_cents then
    v_changes := v_changes || jsonb_build_object('unit_price_cents', p_unit_price_cents);
  end if;
  if coalesce(p_vat_rate, 21) is distinct from v_old.vat_rate then
    v_changes := v_changes || jsonb_build_object('vat_rate', coalesce(p_vat_rate, 21));
  end if;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'update', 'service', p_id, jsonb_build_object('name', v_old.name) || v_changes);
end;
$$;

create function public.set_service_active(p_id uuid, p_active boolean)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_name text;
begin
  if not public.is_admin() then
    raise exception 'RN-07: solo un administrador puede cambiar servicios' using errcode = '42501';
  end if;

  update public.services s set is_active = p_active where s.id = p_id
  returning s.name into v_name;
  if not found then
    raise exception 'El servicio % no existe', p_id using errcode = 'P0002';
  end if;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(), case when p_active then 'activate' else 'deactivate' end, 'service', p_id,
    jsonb_build_object('name', v_name, 'is_active', p_active)
  );
end;
$$;

-- Presupuestos ---------------------------------------------------------------
-- Sin p_id crea; con p_id edita solo un borrador. Reemplaza todas las líneas.
create function public.save_quote(
  p_id uuid,
  p_client_id uuid,
  p_notes text,
  p_lines jsonb
)
returns table (id uuid, code text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old public.quotes%rowtype;
  v_id uuid;
  v_code text;
  v_count int;
begin
  if not public.is_admin() then
    raise exception 'RN-07: solo un administrador gestiona presupuestos' using errcode = '42501';
  end if;

  if p_id is not null then
    select * into v_old from public.quotes q where q.id = p_id for update;
    if not found then
      raise exception 'El presupuesto % no existe', p_id using errcode = 'P0002';
    end if;
    if v_old.status <> 'draft' then
      raise exception 'QUOTE_NOT_DRAFT: el presupuesto % está % y no se puede editar',
        v_old.code, v_old.status using errcode = '23514';
    end if;
  end if;

  -- RN-01: cliente activo (al crear o al cambiarlo).
  if (p_id is null or p_client_id is distinct from v_old.client_id)
     and not exists (select 1 from public.clients c where c.id = p_client_id and c.is_active) then
    raise exception 'RN-01: el cliente no existe o está desactivado' using errcode = '23514';
  end if;

  if p_id is null then
    insert into public.quotes as q (client_id, notes, created_by)
    values (p_client_id, p_notes, auth.uid())
    returning q.id, q.code into v_id, v_code;
  else
    update public.quotes q set client_id = p_client_id, notes = p_notes where q.id = p_id;
    v_id := p_id;
    v_code := v_old.code;
    delete from public.quote_lines ql where ql.quote_id = p_id;
  end if;

  insert into public.quote_lines
    (quote_id, service_id, description, quantity, unit_price_cents, vat_rate, position)
  select v_id, l.service_id, l.description, l.quantity, l.unit_price_cents, l.vat_rate, l.position
  from public.billing_lines_from_json(p_lines) l;
  get diagnostics v_count = row_count;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(), case when p_id is null then 'create' else 'update' end, 'quote', v_id,
    jsonb_build_object('code', v_code, 'client_id', p_client_id, 'lines', v_count)
  );

  return query select v_id, v_code;
end;
$$;

create function public.send_quote(p_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old public.quotes%rowtype;
begin
  if not public.is_admin() then
    raise exception 'RN-07: solo un administrador gestiona presupuestos' using errcode = '42501';
  end if;

  select * into v_old from public.quotes q where q.id = p_id for update;
  if not found then
    raise exception 'El presupuesto % no existe', p_id using errcode = 'P0002';
  end if;
  if v_old.status <> 'draft' then
    raise exception 'QUOTE_TRANSITION: solo se envía un borrador (está %)', v_old.status
      using errcode = '23514';
  end if;
  if not exists (select 1 from public.quote_lines ql where ql.quote_id = p_id) then
    raise exception 'QUOTE_NO_LINES: el presupuesto necesita al menos una línea'
      using errcode = '23514';
  end if;

  update public.quotes q set status = 'sent', sent_at = now() where q.id = p_id;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'send', 'quote', p_id, jsonb_build_object('code', v_old.code));

  return v_old.code;
end;
$$;

create function public.reject_quote(p_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old public.quotes%rowtype;
begin
  if not public.is_admin() then
    raise exception 'RN-07: solo un administrador gestiona presupuestos' using errcode = '42501';
  end if;

  select * into v_old from public.quotes q where q.id = p_id for update;
  if not found then
    raise exception 'El presupuesto % no existe', p_id using errcode = 'P0002';
  end if;
  if v_old.status not in ('draft', 'sent') then
    raise exception 'QUOTE_TRANSITION: el presupuesto está % y no se puede rechazar', v_old.status
      using errcode = '23514';
  end if;

  update public.quotes q set status = 'rejected', decided_at = now() where q.id = p_id;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(), 'reject', 'quote', p_id,
    jsonb_build_object('code', v_old.code, 'from_status', v_old.status)
  );

  return v_old.code;
end;
$$;

-- Crea la orden (sin técnico, nace pending), copia las líneas y enlaza el presupuesto.
-- Todo o nada: cualquier error (cliente desactivado, fechas…) deshace la transacción.
create function public.accept_quote(
  p_id uuid,
  p_title text,
  p_description text,
  p_priority public.work_order_priority,
  p_type public.work_order_type,
  p_scheduled_start timestamptz,
  p_scheduled_end timestamptz
)
returns table (work_order_id uuid, code text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old public.quotes%rowtype;
  v_wo_id uuid;
  v_wo_code text;
begin
  if not public.is_admin() then
    raise exception 'RN-07: solo un administrador gestiona presupuestos' using errcode = '42501';
  end if;

  select * into v_old from public.quotes q where q.id = p_id for update;
  if not found then
    raise exception 'El presupuesto % no existe', p_id using errcode = 'P0002';
  end if;
  if v_old.status <> 'sent' then
    raise exception 'QUOTE_TRANSITION: solo se acepta un presupuesto enviado (está %)', v_old.status
      using errcode = '23514';
  end if;

  select wo.id, wo.code into v_wo_id, v_wo_code
  from public.create_work_order(
    v_old.client_id, p_title, p_description, p_priority, p_type,
    p_scheduled_start, p_scheduled_end, null
  ) wo;

  -- Copia literal de las líneas del presupuesto (RN-08: no se releen los servicios).
  insert into public.work_order_lines
    (work_order_id, service_id, description, quantity, unit_price_cents, vat_rate, position)
  select v_wo_id, ql.service_id, ql.description, ql.quantity, ql.unit_price_cents, ql.vat_rate,
         ql.position
  from public.quote_lines ql
  where ql.quote_id = p_id
  order by ql.position;

  update public.quotes q
     set status = 'accepted', work_order_id = v_wo_id, decided_at = now()
   where q.id = p_id;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(), 'accept', 'quote', p_id,
    jsonb_build_object('code', v_old.code, 'work_order_id', v_wo_id, 'work_order_code', v_wo_code)
  );

  return query select v_wo_id, v_wo_code;
end;
$$;

-- Líneas de una orden ----------------------------------------------------------
create function public.set_work_order_lines(p_id uuid, p_lines jsonb)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old public.work_orders%rowtype;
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

  delete from public.work_order_lines wl where wl.work_order_id = p_id;

  insert into public.work_order_lines
    (work_order_id, service_id, description, quantity, unit_price_cents, vat_rate, position)
  select p_id, l.service_id, l.description, l.quantity, l.unit_price_cents, l.vat_rate, l.position
  from public.billing_lines_from_json(p_lines) l;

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

-- Ganancias ------------------------------------------------------------------
-- Base sin IVA de las órdenes completed agrupada por completed_at (Europe/Madrid) en
-- [p_from, p_to). Devuelve todos los tramos del rango, también los vacíos (0), para el gráfico.
create function public.earnings_series(
  p_from timestamptz,
  p_to timestamptz,
  p_bucket text
)
returns table (bucket_start timestamptz, earnings_cents bigint, completed_count bigint)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_step interval;
begin
  if not public.is_admin() then
    raise exception 'RN-07: solo un administrador ve las ganancias' using errcode = '42501';
  end if;
  if p_bucket not in ('day', 'week', 'month') then
    raise exception 'p_bucket debe ser day, week o month' using errcode = '22023';
  end if;
  v_step := ('1 ' || p_bucket)::interval;

  return query
  with buckets as (
    select g as local_start
    from generate_series(
      date_trunc(p_bucket, p_from at time zone 'Europe/Madrid'),
      (p_to at time zone 'Europe/Madrid') - interval '1 microsecond',
      v_step
    ) g
  ),
  orders as (
    select
      date_trunc(p_bucket, wo.completed_at at time zone 'Europe/Madrid') as local_start,
      coalesce((
        select sum(round(wl.quantity * wl.unit_price_cents))
        from public.work_order_lines wl
        where wl.work_order_id = wo.id
      ), 0) as base_cents
    from public.work_orders wo
    where wo.status = 'completed'
      and wo.completed_at >= p_from
      and wo.completed_at < p_to
  )
  select
    b.local_start at time zone 'Europe/Madrid',
    coalesce(sum(o.base_cents), 0)::bigint,
    count(o.local_start)::bigint
  from buckets b
  left join orders o on o.local_start = b.local_start
  group by b.local_start
  order by b.local_start;
end;
$$;

-- Permisos de ejecución: solo usuarios autenticados (el rol lo comprueba cada función).
revoke all on function public.billing_lines_from_json(jsonb) from public, anon;
revoke all on function public.create_service(text, text, integer, numeric) from public, anon;
revoke all on function public.update_service(uuid, text, text, integer, numeric) from public, anon;
revoke all on function public.set_service_active(uuid, boolean) from public, anon;
revoke all on function public.save_quote(uuid, uuid, text, jsonb) from public, anon;
revoke all on function public.send_quote(uuid) from public, anon;
revoke all on function public.reject_quote(uuid) from public, anon;
revoke all on function public.accept_quote(
  uuid, text, text, public.work_order_priority, public.work_order_type, timestamptz, timestamptz
) from public, anon;
revoke all on function public.set_work_order_lines(uuid, jsonb) from public, anon;
revoke all on function public.earnings_series(timestamptz, timestamptz, text) from public, anon;

grant execute on function public.billing_lines_from_json(jsonb) to authenticated;
grant execute on function public.create_service(text, text, integer, numeric) to authenticated;
grant execute on function public.update_service(uuid, text, text, integer, numeric) to authenticated;
grant execute on function public.set_service_active(uuid, boolean) to authenticated;
grant execute on function public.save_quote(uuid, uuid, text, jsonb) to authenticated;
grant execute on function public.send_quote(uuid) to authenticated;
grant execute on function public.reject_quote(uuid) to authenticated;
grant execute on function public.accept_quote(
  uuid, text, text, public.work_order_priority, public.work_order_type, timestamptz, timestamptz
) to authenticated;
grant execute on function public.set_work_order_lines(uuid, jsonb) to authenticated;
grant execute on function public.earnings_series(timestamptz, timestamptz, text) to authenticated;
