-- FlowFix · Límite de peticiones (RN-13; docs/DATABASE.md §3 rate_limits; Issue #99).
-- 1. Tabla rate_limits: contadores por clave y ventana fija. RLS activada sin
--    políticas y sin grants para anon ni authenticated: la app no la ve.
-- 2. check_rate_limit: SECURITY DEFINER, search_path = '', EXECUTE solo para
--    service_role (la llama src/lib/security/rate-limit.ts, server-only).
-- 3. release_rate_limit: devuelve una reserva del login (mismas garantías).
-- No destructiva: solo crea objetos nuevos.

-- ---------------------------------------------------------------------------
-- 1. Tabla
-- ---------------------------------------------------------------------------
-- key: `login:email-ip:<hash>`, `login:ip:<hash>`, `login:email:<hash>`,
-- `photo:<user_id>`, `user-create:<user_id>`. Email e IP con SHA-256, nunca en claro.
create table public.rate_limits (
  key text primary key check (char_length(key) between 1 and 200),
  count integer not null check (count >= 0),
  window_start timestamptz not null,
  expires_at timestamptz not null,
  check (expires_at > window_start)
);

create index rate_limits_expires_at_idx on public.rate_limits (expires_at);

alter table public.rate_limits enable row level security;

-- Sin políticas. Se retiran también los privilegios por defecto del esquema public.
revoke all on table public.rate_limits from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Función atómica
-- ---------------------------------------------------------------------------
-- Ventana fija de p_window_seconds. En una sola sentencia (INSERT … ON CONFLICT
-- … DO UPDATE): crea la fila, reinicia la ventana si ha caducado y suma 1 si
-- p_consume. Devuelve:
--   limited      con p_consume = false: el contador ya ha llegado al límite
--                (el siguiente intento estaría de más);
--                con p_consume = true: este intento supera el límite.
--   retry_after  segundos hasta que caduque la ventana (0 si no está limitado).
-- El contador no pasa de p_limit + 1 (no crece sin fin con peticiones bloqueadas).
-- Purga oportunista: hasta 100 filas caducadas por llamada, sin esperar bloqueos.
create function public.check_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer,
  p_consume boolean
)
returns table (limited boolean, retry_after integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_count integer;
  v_expires timestamptz;
  v_limited boolean;
begin
  if p_key is null or char_length(p_key) not between 1 and 200
     or p_limit is null or p_limit < 1
     or p_window_seconds is null or p_window_seconds not between 1 and 86400
     or p_consume is null then
    raise exception 'RATE_LIMIT_ARGS: argumentos no válidos' using errcode = '22023';
  end if;

  delete from public.rate_limits
  where key in (
    select r.key from public.rate_limits r
    where r.expires_at <= v_now and r.key <> p_key
    limit 100
    for update skip locked
  );

  insert into public.rate_limits as r (key, count, window_start, expires_at)
  values (
    p_key,
    case when p_consume then 1 else 0 end,
    v_now,
    v_now + make_interval(secs => p_window_seconds)
  )
  on conflict (key) do update set
    count = case
      when r.expires_at <= v_now then excluded.count
      when p_consume then least(r.count + 1, p_limit + 1)
      else r.count
    end,
    window_start = case when r.expires_at <= v_now then v_now else r.window_start end,
    expires_at = case when r.expires_at <= v_now then excluded.expires_at else r.expires_at end
  returning r.count, r.expires_at into v_count, v_expires;

  v_limited := case when p_consume then v_count > p_limit else v_count >= p_limit end;

  return query select
    v_limited,
    case when v_limited
      then greatest(1, ceil(extract(epoch from (v_expires - v_now)))::integer)
      else 0
    end;
end;
$$;

revoke all on function public.check_rate_limit(text, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Devolución de una reserva (login correcto o fallo de red de Auth)
-- ---------------------------------------------------------------------------
-- Resta 1 al contador de la ventana vigente, sin bajar de 0. Si la ventana ha
-- caducado o la clave no existe, no hace nada (no se devuelve a una ventana nueva).
create function public.release_rate_limit(p_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_key is null or char_length(p_key) not between 1 and 200 then
    raise exception 'RATE_LIMIT_ARGS: argumentos no válidos' using errcode = '22023';
  end if;

  update public.rate_limits
  set count = greatest(count - 1, 0)
  where key = p_key and expires_at > now();
end;
$$;

revoke all on function public.release_rate_limit(text) from public, anon, authenticated;
grant execute on function public.release_rate_limit(text) to service_role;
