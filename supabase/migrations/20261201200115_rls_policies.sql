-- FLOW · Seguridad (docs/DATABASE.md §5; RN-05 y RN-06).
-- RLS en todas las tablas. Sin políticas DELETE: el borrado físico queda bloqueado.
-- La restricción de columnas del técnico en work_orders la aplica el trigger
-- work_orders_before_write (RLS no filtra por columna).

alter table public.profiles           enable row level security;
alter table public.clients            enable row level security;
alter table public.technicians        enable row level security;
alter table public.work_orders        enable row level security;
alter table public.work_order_history enable row level security;
alter table public.activity_logs      enable row level security;

-- Privilegios: anon sin acceso; nadie borra ni trunca desde la API;
-- historial y auditoría sin UPDATE; historial sin INSERT directo (solo trigger).
revoke all on public.profiles, public.clients, public.technicians, public.work_orders,
  public.work_order_history, public.activity_logs from anon;
revoke delete, truncate on public.profiles, public.clients, public.technicians, public.work_orders,
  public.work_order_history, public.activity_logs from authenticated;
revoke update on public.work_order_history, public.activity_logs from authenticated;
revoke insert on public.work_order_history from authenticated;
revoke all on sequence public.work_order_code_seq from anon;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create policy profiles_select on public.profiles
  for select to authenticated
  using ((select public.is_admin()) or id = (select auth.uid()));

create policy profiles_insert_admin on public.profiles
  for insert to authenticated
  with check ((select public.is_admin()));

create policy profiles_update_admin on public.profiles
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- clients
-- ---------------------------------------------------------------------------
create policy clients_select on public.clients
  for select to authenticated
  using (
    (select public.is_admin())
    or exists (
      select 1 from public.work_orders wo
      where wo.client_id = clients.id
        and wo.technician_id = (select public.current_technician_id())
    )
  );

create policy clients_insert_admin on public.clients
  for insert to authenticated
  with check ((select public.is_admin()));

create policy clients_update_admin on public.clients
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- technicians
-- ---------------------------------------------------------------------------
create policy technicians_select on public.technicians
  for select to authenticated
  using ((select public.is_admin()) or profile_id = (select auth.uid()));

create policy technicians_insert_admin on public.technicians
  for insert to authenticated
  with check ((select public.is_admin()));

create policy technicians_update_admin on public.technicians
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- work_orders
-- ---------------------------------------------------------------------------
create policy work_orders_select on public.work_orders
  for select to authenticated
  using (
    (select public.is_admin())
    or technician_id = (select public.current_technician_id())
  );

create policy work_orders_insert_admin on public.work_orders
  for insert to authenticated
  with check ((select public.is_admin()) and created_by = (select auth.uid()));

create policy work_orders_update on public.work_orders
  for update to authenticated
  using (
    (select public.is_admin())
    or technician_id = (select public.current_technician_id())
  )
  with check (
    (select public.is_admin())
    or technician_id = (select public.current_technician_id())
  );

-- ---------------------------------------------------------------------------
-- work_order_history (lectura; inserción solo vía trigger SECURITY DEFINER)
-- ---------------------------------------------------------------------------
create policy work_order_history_select on public.work_order_history
  for select to authenticated
  using (
    (select public.is_admin())
    or exists (
      select 1 from public.work_orders wo
      where wo.id = work_order_history.work_order_id
        and wo.technician_id = (select public.current_technician_id())
    )
  );

-- ---------------------------------------------------------------------------
-- activity_logs (admin: lectura e inserción propia; técnico: sin acceso)
-- ---------------------------------------------------------------------------
create policy activity_logs_select_admin on public.activity_logs
  for select to authenticated
  using ((select public.is_admin()));

create policy activity_logs_insert_admin on public.activity_logs
  for insert to authenticated
  with check ((select public.is_admin()) and actor_id = (select auth.uid()));
