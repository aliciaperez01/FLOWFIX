-- FLOW · Bloquear cierra las sesiones abiertas (docs/DATABASE.md §4; Issue #19).
-- revoke_user_sessions borra las filas de auth.sessions del usuario; auth.refresh_tokens
-- y auth.mfa_amr_claims caen con ellas (FK session_id ON DELETE CASCADE). Así, al
-- desbloquear, un refresh token antiguo ya no sirve y tiene que iniciar sesión de nuevo.
-- SECURITY DEFINER porque escribe en el esquema auth. Errores: 42501 (no admin),
-- 23514 (revocarse a sí mismo).

create function public.revoke_user_sessions(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede revocar sesiones'
      using errcode = '42501';
  end if;

  if p_user_id = auth.uid() then
    raise exception 'Un administrador no puede revocar sus propias sesiones'
      using errcode = '23514';
  end if;

  delete from auth.sessions where user_id = p_user_id;
end;
$$;

revoke all on function public.revoke_user_sessions(uuid) from public, anon;
grant execute on function public.revoke_user_sessions(uuid) to authenticated;

-- set_user_active: igual que en 20261202220000_user_management_rpc.sql, y al
-- bloquear revoca las sesiones dentro de la misma transacción.
create or replace function public.set_user_active(
  p_user_id uuid,
  p_active boolean
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_full_name text;
begin
  if not public.is_admin() then
    raise exception 'RN-05: solo un administrador puede bloquear o desbloquear usuarios'
      using errcode = '42501';
  end if;

  if p_user_id = auth.uid() then
    raise exception 'Un administrador no puede cambiar su propio acceso'
      using errcode = '23514';
  end if;

  update public.profiles
     set is_active = p_active
   where id = p_user_id
  returning full_name into v_full_name;

  if v_full_name is null then
    raise exception 'El usuario % no existe', p_user_id
      using errcode = 'P0002';
  end if;

  -- Al bloquear, el técnico deja de ser asignable y se cierran sus sesiones.
  -- Desbloquear no reactiva su ficha: se reactiva aparte desde /technicians.
  if not p_active then
    update public.technicians
       set is_active = false
     where profile_id = p_user_id
       and is_active;

    perform public.revoke_user_sessions(p_user_id);
  end if;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(),
    case when p_active then 'update' else 'deactivate' end,
    'profile',
    p_user_id,
    case
      when p_active then jsonb_build_object('full_name', v_full_name, 'is_active', true)
      else jsonb_build_object('full_name', v_full_name)
    end
  );

  return v_full_name;
end;
$$;
