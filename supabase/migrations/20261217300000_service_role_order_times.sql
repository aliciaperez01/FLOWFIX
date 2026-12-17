-- FlowFix · Marcas de tiempo traídas por service_role (Issue #102; docs/DATABASE.md work_orders).
-- work_orders_a_stamp_status_times fija started_at/completed_at = now() al cambiar de estado.
-- Excepción: si escribe service_role (carga de datos de demo, scripts/load-demo-data.mjs) y la
-- sentencia trae el valor en esa transición, se respeta. RN-03 (no futuras, completed ≥ started)
-- lo siguen comprobando work_orders_before_write y el CHECK.
-- Rol: mismo criterio que profiles_protect_owner (current_user y GUC `role` de PostgREST).
-- Para cualquier otro rol (authenticated, anon, postgres) el comportamiento es el de 20261204100000.

create or replace function public.work_orders_stamp_status_times()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_changed boolean := new.status is distinct from old.status;
  v_service boolean :=
    current_user = 'service_role'
    or coalesce(current_setting('role', true), '') = 'service_role';
begin
  new.started_at := case
    when v_changed and new.status = 'in_progress' then
      case when v_service and new.started_at is distinct from old.started_at
           then new.started_at else now() end
    else old.started_at
  end;
  new.completed_at := case
    when v_changed and new.status = 'completed' then
      case when v_service and new.completed_at is distinct from old.completed_at
           then new.completed_at else now() end
    else old.completed_at
  end;
  return new;
end;
$$;
