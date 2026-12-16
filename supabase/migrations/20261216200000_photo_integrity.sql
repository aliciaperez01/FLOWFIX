-- FlowFix · Integridad de las fotos (Issue #87; DATABASE §3 work_order_photos, ARCHITECTURE §4 «Fotos»).
-- H-04: la fila de foto solo se inserta si su objeto ya existe en el bucket work-order-photos
--       (el servidor sube primero con service_role y después inserta la fila).
-- H-08: size_bytes ≤ 2 MB, igual que el límite del bucket (WebP recodificado).

create or replace function public.check_work_order_photo()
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
    -- Sin archivo no hay foto: evita filas fantasma que ocupen uno de los 3 huecos.
    if not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'work-order-photos'
        and o.name = new.storage_path
    ) then
      raise exception 'PHOTO_FORBIDDEN: la foto no tiene archivo en el almacenamiento' using errcode = '42501';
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

-- No destructiva: ninguna fila guardada supera 2 MB (el bucket ya lo limitaba).
alter table public.work_order_photos
  drop constraint work_order_photos_size_bytes_check;
alter table public.work_order_photos
  add constraint work_order_photos_size_bytes_check check (size_bytes between 1 and 2097152);
