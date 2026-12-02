-- FLOW · Marcas de tiempo del técnico (docs/DATABASE.md §4; Issue #23).
-- Al pasar a in_progress la BD fija started_at = now(); al pasar a completed, completed_at = now().
-- En cualquier otro UPDATE se conservan los valores anteriores: nadie escribe started_at ni
-- completed_at a mano. No dependen del reloj del servidor de la app ni se pueden manipular (RN-03).
--
-- Orden: los BEFORE de una tabla se ejecutan por orden alfabético del nombre del trigger.
-- `work_orders_a_stamp_status_times` va antes que `work_orders_before_write`, así la
-- validación (RN-03, RN-02 y transiciones) ya ve los valores puestos por la BD.

create function public.work_orders_stamp_status_times()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_changed boolean := new.status is distinct from old.status;
begin
  new.started_at := case
    when v_changed and new.status = 'in_progress' then now()
    else old.started_at
  end;
  new.completed_at := case
    when v_changed and new.status = 'completed' then now()
    else old.completed_at
  end;
  return new;
end;
$$;

create trigger work_orders_a_stamp_status_times
  before update on public.work_orders
  for each row execute function public.work_orders_stamp_status_times();
