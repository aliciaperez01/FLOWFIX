-- FlowFix · Triggers de integridad de presupuestos y líneas (Issue #56; DATABASE §4).
-- Las RPC de #49 aplican las reglas, pero el admin escribe directamente en las tablas y la
-- service_role evita la RLS. Estos triggers las imponen para cualquier rol (sin excepción admin).
-- 1. quotes: nace en draft; code/created_by inmutables; datos congelados fuera de draft;
--    transiciones draft→sent, draft|sent→rejected, sent→accepted; accepted/rejected inmutables.
-- 2. quote_lines: solo se escriben si el presupuesto (origen y destino) está en draft.
-- 3. work_order_lines: no se escriben si la orden (origen o destino) está completed/cancelled.
-- Concurrencia: los triggers de líneas bloquean las filas padre FOR SHARE en orden de id
-- (las RPC ya tienen el padre FOR UPDATE en la misma transacción: no hay espera ni deadlock).
-- Si el padre no existe (borrado en cascada o FK inválida) no se bloquea nada: decide la FK.
-- 4. Sin DELETE físico de quotes ni work_orders y sin TRUNCATE de quotes, quote_lines,
--    work_order_lines ni work_orders, para ningún rol (incluida service_role): RN-06.
--    Las líneas sueltas sí se borran (borradores y set_work_order_lines las reemplazan).
-- Errores 23514 con prefijos QUOTE_TRANSITION, QUOTE_LOCKED, QUOTE_NO_LINES,
-- QUOTE_CLIENT_MISMATCH y ORDER_LINES_LOCKED; 42501 en borrado/vaciado (prevent_physical_delete).

-- ---------------------------------------------------------------------------
-- 1. quotes
-- ---------------------------------------------------------------------------
create function public.quotes_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft'
       or new.sent_at is not null or new.decided_at is not null or new.work_order_id is not null then
      raise exception 'QUOTE_TRANSITION: un presupuesto nace en borrador, sin envío ni decisión'
        using errcode = '23514';
    end if;
    return new;
  end if;

  -- UPDATE
  if new.code is distinct from old.code or new.created_by is distinct from old.created_by then
    raise exception 'QUOTE_LOCKED: el código y el autor del presupuesto % no se pueden cambiar',
      old.code using errcode = '23514';
  end if;

  if old.status in ('accepted', 'rejected') then
    if (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
      raise exception 'QUOTE_LOCKED: el presupuesto % está % y no se puede modificar',
        old.code, old.status using errcode = '23514';
    end if;
    return new;
  end if;

  if old.status <> 'draft'
     and (new.client_id is distinct from old.client_id or new.notes is distinct from old.notes) then
    raise exception 'QUOTE_LOCKED: el presupuesto % está % y sus datos no se pueden cambiar',
      old.code, old.status using errcode = '23514';
  end if;

  if new.status = old.status then
    if new.sent_at is distinct from old.sent_at
       or new.decided_at is distinct from old.decided_at
       or new.work_order_id is distinct from old.work_order_id then
      raise exception 'QUOTE_TRANSITION: envío, decisión y orden solo cambian al cambiar de estado'
        using errcode = '23514';
    end if;
    return new;
  end if;

  if old.status = 'draft' and new.status = 'sent' then
    if new.sent_at is null
       or new.decided_at is distinct from old.decided_at
       or new.work_order_id is distinct from old.work_order_id then
      raise exception 'QUOTE_TRANSITION: draft → sent solo fija sent_at' using errcode = '23514';
    end if;
    if not exists (select 1 from public.quote_lines ql where ql.quote_id = new.id) then
      raise exception 'QUOTE_NO_LINES: el presupuesto necesita al menos una línea'
        using errcode = '23514';
    end if;
  elsif old.status in ('draft', 'sent') and new.status = 'rejected' then
    if new.decided_at is null
       or new.sent_at is distinct from old.sent_at
       or new.work_order_id is distinct from old.work_order_id then
      raise exception 'QUOTE_TRANSITION: % → rejected solo fija decided_at', old.status
        using errcode = '23514';
    end if;
  elsif old.status = 'sent' and new.status = 'accepted' then
    if new.decided_at is null or new.work_order_id is null
       or new.sent_at is distinct from old.sent_at then
      raise exception 'QUOTE_TRANSITION: sent → accepted fija decided_at y work_order_id'
        using errcode = '23514';
    end if;
    if not exists (
      select 1 from public.work_orders wo
      where wo.id = new.work_order_id and wo.client_id = new.client_id
    ) then
      raise exception 'QUOTE_CLIENT_MISMATCH: la orden del presupuesto % debe ser del mismo cliente',
        old.code using errcode = '23514';
    end if;
  else
    raise exception 'QUOTE_TRANSITION: transición no válida % → %', old.status, new.status
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger quotes_before_write
  before insert or update on public.quotes
  for each row execute function public.quotes_before_write();

-- ---------------------------------------------------------------------------
-- 2. quote_lines
-- ---------------------------------------------------------------------------
create function public.quote_lines_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old_id uuid := case when tg_op in ('UPDATE', 'DELETE') then old.quote_id end;
  v_new_id uuid := case when tg_op in ('INSERT', 'UPDATE') then new.quote_id end;
  v_quote record;
begin
  for v_quote in
    select q.id, q.code, q.status
    from public.quotes q
    where q.id in (v_old_id, v_new_id)
    order by q.id
    for share
  loop
    if v_quote.status <> 'draft' then
      raise exception 'QUOTE_LOCKED: el presupuesto % está % y sus líneas no se pueden cambiar',
        v_quote.code, v_quote.status using errcode = '23514';
    end if;
  end loop;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger quote_lines_before_write
  before insert or update or delete on public.quote_lines
  for each row execute function public.quote_lines_before_write();

-- ---------------------------------------------------------------------------
-- 3. work_order_lines
-- ---------------------------------------------------------------------------
create function public.work_order_lines_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old_id uuid := case when tg_op in ('UPDATE', 'DELETE') then old.work_order_id end;
  v_new_id uuid := case when tg_op in ('INSERT', 'UPDATE') then new.work_order_id end;
  v_order record;
begin
  for v_order in
    select wo.id, wo.code, wo.status
    from public.work_orders wo
    where wo.id in (v_old_id, v_new_id)
    order by wo.id
    for share
  loop
    if v_order.status in ('completed', 'cancelled') then
      raise exception 'ORDER_LINES_LOCKED: la orden % está % y sus líneas no se pueden cambiar',
        v_order.code, v_order.status using errcode = '23514';
    end if;
  end loop;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger work_order_lines_before_write
  before insert or update or delete on public.work_order_lines
  for each row execute function public.work_order_lines_before_write();

-- ---------------------------------------------------------------------------
-- 4. Sin borrado físico ni vaciado (RN-06), también para service_role
-- ---------------------------------------------------------------------------
create function public.prevent_physical_delete()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'RN-06: no se permite borrar ni vaciar %; usa la cancelación o la baja lógica',
    tg_table_name using errcode = '42501';
end;
$$;

create trigger quotes_no_delete
  before delete on public.quotes
  for each row execute function public.prevent_physical_delete();
create trigger work_orders_no_delete
  before delete on public.work_orders
  for each row execute function public.prevent_physical_delete();

create trigger quotes_no_truncate
  before truncate on public.quotes
  for each statement execute function public.prevent_physical_delete();
create trigger quote_lines_no_truncate
  before truncate on public.quote_lines
  for each statement execute function public.prevent_physical_delete();
create trigger work_order_lines_no_truncate
  before truncate on public.work_order_lines
  for each statement execute function public.prevent_physical_delete();
create trigger work_orders_no_truncate
  before truncate on public.work_orders
  for each statement execute function public.prevent_physical_delete();

-- Funciones de trigger: nadie las invoca directamente.
revoke all on function public.quotes_before_write() from public, anon, authenticated;
revoke all on function public.quote_lines_before_write() from public, anon, authenticated;
revoke all on function public.work_order_lines_before_write() from public, anon, authenticated;
revoke all on function public.prevent_physical_delete() from public, anon, authenticated;
