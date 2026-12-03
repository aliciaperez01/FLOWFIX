-- FLOW · Historial de una orden para el técnico (docs/DATABASE.md §4; SPEC F-OT-6; Issue #25).
-- SECURITY DEFINER porque el técnico no puede leer perfiles ajenos por RLS y debe ver el nombre
-- de los técnicos a los que se asignó la orden. Solo devuelve el nombre (profiles.full_name), nunca
-- otros datos de perfil ni ids (technician_changed y changed_by_self se calculan aquí).
-- Errores: 42501 si quien llama no es el técnico asignado ahora a la orden (o la orden no existe).

create function public.list_my_work_order_history(p_work_order_id uuid)
returns table (
  id uuid,
  created_at timestamptz,
  from_status public.work_order_status,
  to_status public.work_order_status,
  from_technician_name text,
  to_technician_name text,
  technician_changed boolean,
  changed_by_self boolean,
  note text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_technician_id uuid := public.current_technician_id();
begin
  if v_technician_id is null or not exists (
    select 1
    from public.work_orders wo
    where wo.id = p_work_order_id
      and wo.technician_id = v_technician_id
  ) then
    raise exception 'RN-05: solo el técnico asignado puede ver el historial de la orden'
      using errcode = '42501';
  end if;

  return query
  select
    h.id,
    h.created_at,
    h.from_status,
    h.to_status,
    fp.full_name,
    tp.full_name,
    h.from_technician_id is distinct from h.to_technician_id,
    h.changed_by = auth.uid(),
    h.note
  from public.work_order_history h
  left join public.technicians ft on ft.id = h.from_technician_id
  left join public.profiles fp on fp.id = ft.profile_id
  left join public.technicians tt on tt.id = h.to_technician_id
  left join public.profiles tp on tp.id = tt.profile_id
  where h.work_order_id = p_work_order_id
  order by h.created_at, h.id;
end;
$$;

revoke all on function public.list_my_work_order_history(uuid) from public, anon;
grant execute on function public.list_my_work_order_history(uuid) to authenticated;
