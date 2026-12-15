-- FlowFix · Avisos dentro de la app (Issue #67; SPEC F-NOT-1; DATABASE §2, §3 notifications, §4, §5).
-- Un aviso por asignación o reasignación de una orden, solo para el técnico nuevo (no al
-- desasignar ni si el técnico no cambia). Cada usuario ve solo los suyos.
-- Escrituras: INSERT solo vía trigger (SECURITY DEFINER); UPDATE solo de read_at vía
-- mark_notifications_read (SECURITY DEFINER). authenticated solo tiene SELECT (RLS).
-- Sin datos de precios (RN-07): solo referencia a la orden.

create type public.notification_kind as enum ('work_order_assigned');

create table public.notifications (
  id            uuid primary key default gen_random_uuid(),
  recipient_id  uuid not null references public.profiles (id) on delete restrict,
  kind          public.notification_kind not null,
  work_order_id uuid not null references public.work_orders (id) on delete restrict,
  created_at    timestamptz not null default now(),
  read_at       timestamptz
);

create index notifications_unread_idx
  on public.notifications (recipient_id, created_at desc) where read_at is null;
create index notifications_recipient_idx
  on public.notifications (recipient_id, created_at desc);
create index notifications_work_order_idx on public.notifications (work_order_id);

-- ---------------------------------------------------------------------------
-- RLS: solo las propias. authenticated no inserta, no actualiza ni borra.
-- ---------------------------------------------------------------------------
alter table public.notifications enable row level security;

revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;

create policy notifications_select_own on public.notifications
  for select to authenticated
  using (recipient_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Trigger: aviso al técnico nuevo al asignar o reasignar.
-- ---------------------------------------------------------------------------
create function public.notify_work_order_assigned()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.technician_id is not null
     and (tg_op = 'INSERT' or new.technician_id is distinct from old.technician_id) then
    insert into public.notifications (recipient_id, kind, work_order_id)
    select t.profile_id, 'work_order_assigned', new.id
    from public.technicians t
    where t.id = new.technician_id;
  end if;
  return null;
end;
$$;

revoke all on function public.notify_work_order_assigned() from public, anon, authenticated;

create trigger work_orders_notify_assigned
  after insert or update of technician_id on public.work_orders
  for each row
  execute function public.notify_work_order_assigned();

-- ---------------------------------------------------------------------------
-- RPC
-- ---------------------------------------------------------------------------
-- Marca leídas las propias no leídas: las indicadas o todas (p_ids NULL). Devuelve cuántas.
-- Los ids ajenos o inexistentes se ignoran (no revelan nada).
create function public.mark_notifications_read(p_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
begin
  if v_uid is null then
    raise exception 'RN-05: sesión requerida' using errcode = '42501';
  end if;

  update public.notifications n
    set read_at = now()
    where n.recipient_id = v_uid
      and n.read_at is null
      and (p_ids is null or n.id = any (p_ids));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;

-- N.º de avisos propios sin leer (RLS + filtro explícito).
create function public.unread_notifications_count()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer
  from public.notifications n
  where n.recipient_id = (select auth.uid())
    and n.read_at is null;
$$;

revoke all on function public.unread_notifications_count() from public, anon;
grant execute on function public.unread_notifications_count() to authenticated;
