-- Recargo de fin de semana (#66, RN-10, F-PRE-5, DATABASE §3).
-- Sin columna nueva: la orden programada en sábado o domingo (Europe/Madrid) suma
-- round(base × 25 / 100) a su base sin IVA y round(iva × 25 / 100) a su IVA. La misma
-- fórmula y la misma constante están en src/lib/billing/money.ts. Como las órdenes
-- completed no cambian de fecha, el recargo queda congelado al completarse (RN-08).

-- Porcentaje del recargo: única constante en BD.
create function public.weekend_surcharge_rate()
returns integer
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 25
$$;

-- ¿La orden empieza en sábado o domingo en Europe/Madrid? Sin fecha → false.
-- STABLE (no IMMUTABLE): la conversión de zona depende de la base de datos de zonas horarias.
create function public.is_weekend_order(p_scheduled_start timestamptz)
returns boolean
language sql
stable
parallel safe
set search_path = ''
as $$
  select coalesce(extract(isodow from p_scheduled_start at time zone 'Europe/Madrid') in (6, 7), false)
$$;

-- Recargo de un importe en céntimos (base o IVA): round(importe × 25 / 100); 0 si no es fin de semana.
create function public.weekend_surcharge_cents(p_cents numeric, p_scheduled_start timestamptz)
returns bigint
language sql
stable
parallel safe
set search_path = ''
as $$
  select case
    when public.is_weekend_order(p_scheduled_start)
      then round(coalesce(p_cents, 0) * public.weekend_surcharge_rate() / 100)::bigint
    else 0::bigint
  end
$$;

-- Ganancias (F-PAN-1): base sin IVA de las completadas + su recargo de fin de semana (RN-10).
-- Misma firma y contrato que la versión de #49.
create or replace function public.earnings_series(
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
  order_base as (
    select
      date_trunc(p_bucket, wo.completed_at at time zone 'Europe/Madrid') as local_start,
      wo.scheduled_start,
      coalesce((
        select sum(round(wl.quantity * wl.unit_price_cents))
        from public.work_order_lines wl
        where wl.work_order_id = wo.id
      ), 0) as base_cents
    from public.work_orders wo
    where wo.status = 'completed'
      and wo.completed_at >= p_from
      and wo.completed_at < p_to
  ),
  orders as (
    select
      ob.local_start,
      ob.base_cents + public.weekend_surcharge_cents(ob.base_cents, ob.scheduled_start) as base_cents
    from order_base ob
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

revoke all on function public.weekend_surcharge_rate() from public, anon;
revoke all on function public.is_weekend_order(timestamptz) from public, anon;
revoke all on function public.weekend_surcharge_cents(numeric, timestamptz) from public, anon;
grant execute on function public.weekend_surcharge_rate() to authenticated, service_role;
grant execute on function public.is_weekend_order(timestamptz) to authenticated, service_role;
grant execute on function public.weekend_surcharge_cents(numeric, timestamptz) to authenticated, service_role;
