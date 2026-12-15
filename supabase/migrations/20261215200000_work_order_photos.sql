-- FlowFix · Fotos de la intervención (Issue #69; SPEC F-OT-8, RN-11; DATABASE §3 work_order_photos, §4, §5).
-- Hasta 3 fotos por orden, solo del técnico asignado y con la orden in_progress; después quedan
-- bloqueadas. El servidor valida y recodifica la imagen (src/lib/photos), sube el objeto con
-- service_role al bucket privado y luego inserta la fila con la sesión del técnico (RLS + trigger).
-- Sin políticas de storage.objects para anon/authenticated: no hay acceso directo al bucket.

create table public.work_order_photos (
  id            uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references public.work_orders (id) on delete restrict,
  technician_id uuid not null references public.technicians (id) on delete restrict,
  storage_path  text not null unique,
  width         integer not null check (width > 0),
  height        integer not null check (height > 0),
  size_bytes    integer not null check (size_bytes between 1 and 8388608),
  created_at    timestamptz not null default now(),
  -- El nombre lo genera el servidor: <work_order_id>/<id>.webp (sin rutas ni nombres del cliente).
  constraint work_order_photos_path_check
    check (storage_path = work_order_id::text || '/' || id::text || '.webp')
);

create index work_order_photos_work_order_idx on public.work_order_photos (work_order_id, created_at);

-- ---------------------------------------------------------------------------
-- RLS: admin lee; el técnico lee, inserta y borra las de sus órdenes asignadas.
-- Sin UPDATE para nadie (las fotos no se editan).
-- ---------------------------------------------------------------------------
alter table public.work_order_photos enable row level security;

revoke all on public.work_order_photos from anon, authenticated;
grant select, insert, delete on public.work_order_photos to authenticated;

create policy work_order_photos_select_admin on public.work_order_photos
  for select to authenticated
  using ((select public.is_admin()));

create policy work_order_photos_select_technician on public.work_order_photos
  for select to authenticated
  using (
    exists (
      select 1 from public.work_orders w
      where w.id = work_order_id
        and w.technician_id = (select public.current_technician_id())
    )
  );

create policy work_order_photos_insert_technician on public.work_order_photos
  for insert to authenticated
  with check (
    technician_id = (select public.current_technician_id())
    and exists (
      select 1 from public.work_orders w
      where w.id = work_order_id
        and w.technician_id = (select public.current_technician_id())
    )
  );

create policy work_order_photos_delete_technician on public.work_order_photos
  for delete to authenticated
  using (
    exists (
      select 1 from public.work_orders w
      where w.id = work_order_id
        and w.technician_id = (select public.current_technician_id())
    )
  );

-- ---------------------------------------------------------------------------
-- Trigger: orden in_progress asignada a quien escribe y máximo 3 por orden.
-- SECURITY DEFINER para bloquear la orden (FOR UPDATE) y contar sin depender de la RLS;
-- la identidad sale de auth.uid() (current_technician_id), nunca de la fila.
-- ---------------------------------------------------------------------------
create function public.check_work_order_photo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid := case when tg_op = 'DELETE' then old.work_order_id else new.work_order_id end;
  v_tech uuid := public.current_technician_id();
  v_order record;
  v_count integer;
begin
  if v_tech is null then
    raise exception 'PHOTO_FORBIDDEN: solo el técnico asignado gestiona las fotos' using errcode = '42501';
  end if;

  select w.status, w.technician_id into v_order
  from public.work_orders w
  where w.id = v_order_id
  for update;

  if not found or v_order.technician_id is distinct from v_tech then
    raise exception 'PHOTO_FORBIDDEN: la orden no está asignada a este técnico' using errcode = '42501';
  end if;

  if v_order.status <> 'in_progress' then
    raise exception 'PHOTO_LOCKED: las fotos solo se cambian con la orden en curso' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    if new.technician_id is distinct from v_tech then
      raise exception 'PHOTO_FORBIDDEN: la foto debe ser del técnico que la sube' using errcode = '42501';
    end if;
    select count(*) into v_count from public.work_order_photos p where p.work_order_id = v_order_id;
    if v_count >= 3 then
      raise exception 'PHOTO_LIMIT: máximo 3 fotos por orden' using errcode = '23514';
    end if;
    return new;
  end if;

  return old;
end;
$$;

revoke all on function public.check_work_order_photo() from public, anon, authenticated;

create trigger work_order_photos_check
  before insert or delete on public.work_order_photos
  for each row
  execute function public.check_work_order_photo();

-- Las fotos no se editan (ni siquiera con privilegios de tabla futuros).
create function public.prevent_work_order_photo_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'PHOTO_LOCKED: las fotos no se modifican' using errcode = '23514';
end;
$$;

revoke all on function public.prevent_work_order_photo_update() from public, anon, authenticated;

create trigger work_order_photos_no_update
  before update on public.work_order_photos
  for each row
  execute function public.prevent_work_order_photo_update();

-- ---------------------------------------------------------------------------
-- Bucket privado: solo WebP recodificado, ≤ 2 MB. Sin políticas en storage.objects
-- (RLS de Storage activada por defecto): solo service_role en servidor sube, borra y firma.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('work-order-photos', 'work-order-photos', false, 2097152, array['image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
