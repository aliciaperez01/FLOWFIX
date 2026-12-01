-- FLOW · Datos de ejemplo SOLO PARA DESARROLLO LOCAL (supabase db reset).
-- Nunca ejecutar en producción. Contraseña de todos los usuarios: flow-dev-123
-- (ver supabase/README.md).
--
-- Los cambios de estado se hacen como lo haría la aplicación: simulando la sesión
-- de cada usuario (request.jwt.claims), para que los triggers registren el autor real.

-- ---------------------------------------------------------------------------
-- Usuarios de auth (admin + 2 técnicos)
-- ---------------------------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
  extensions.crypt('flow-dev-123', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('full_name', u.full_name), now(), now(),
  '', '', '', ''
from (values
  ('00000000-0000-4000-a000-000000000001'::uuid, 'admin@flow.local',    'Ana Admin'),
  ('00000000-0000-4000-a000-000000000002'::uuid, 'tecnico1@flow.local', 'Tomás Técnico'),
  ('00000000-0000-4000-a000-000000000003'::uuid, 'tecnico2@flow.local', 'Teresa Técnica')
) as u(id, email, full_name);

insert into auth.identities (
  id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
)
select
  gen_random_uuid(), u.id::text, u.id,
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  'email', now(), now(), now()
from auth.users u
where u.email like '%@flow.local';

-- ---------------------------------------------------------------------------
-- Perfiles y técnicos
-- ---------------------------------------------------------------------------
insert into public.profiles (id, full_name, role) values
  ('00000000-0000-4000-a000-000000000001', 'Ana Admin',      'admin'),
  ('00000000-0000-4000-a000-000000000002', 'Tomás Técnico',  'technician'),
  ('00000000-0000-4000-a000-000000000003', 'Teresa Técnica', 'technician');

insert into public.technicians (id, profile_id, phone, specialty) values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000002', '600000001', 'Climatización'),
  ('00000000-0000-4000-b000-000000000002', '00000000-0000-4000-a000-000000000003', '600000002', 'Electricidad');

-- ---------------------------------------------------------------------------
-- Clientes
-- ---------------------------------------------------------------------------
insert into public.clients (id, name, tax_id, contact_name, email, phone, address) values
  ('00000000-0000-4000-c000-000000000001', 'Talleres Guadalquivir S.L.', 'B00000001', 'Luis Ruiz',
   'luis@example.com', '954000001', 'C/ Ejemplo 1, Sevilla'),
  ('00000000-0000-4000-c000-000000000002', 'Clínica Triana', 'B00000002', 'Marta Gil',
   'marta@example.com', '954000002', 'C/ Ejemplo 2, Sevilla'),
  ('00000000-0000-4000-c000-000000000003', 'Hotel Macarena', 'B00000003', 'Pablo Sanz',
   'pablo@example.com', '954000003', 'C/ Ejemplo 3, Sevilla');

-- ---------------------------------------------------------------------------
-- Órdenes de trabajo (creadas y gestionadas por el admin)
-- ---------------------------------------------------------------------------
do $$
begin
  perform set_config('request.jwt.claims',
    '{"sub":"00000000-0000-4000-a000-000000000001","role":"authenticated"}', true);

  insert into public.work_orders
    (id, client_id, technician_id, title, description, priority, status,
     scheduled_start, scheduled_end, created_by)
  values
    ('00000000-0000-4000-d000-000000000001', '00000000-0000-4000-c000-000000000001', null,
     'Revisión de caldera', 'Revisión anual', 'medium', 'pending',
     now() + interval '1 day', now() + interval '1 day 2 hours', '00000000-0000-4000-a000-000000000001'),
    ('00000000-0000-4000-d000-000000000002', '00000000-0000-4000-c000-000000000002', null,
     'Avería de aire acondicionado', 'No enfría en consulta 3', 'high', 'pending',
     now() + interval '2 hours', now() + interval '4 hours', '00000000-0000-4000-a000-000000000001'),
    ('00000000-0000-4000-d000-000000000003', '00000000-0000-4000-c000-000000000001',
     '00000000-0000-4000-b000-000000000001',
     'Mantenimiento de climatización', null, 'low', 'assigned',
     now() - interval '1 hour', now() + interval '1 hour', '00000000-0000-4000-a000-000000000001'),
    ('00000000-0000-4000-d000-000000000004', '00000000-0000-4000-c000-000000000003',
     '00000000-0000-4000-b000-000000000002',
     'Cuadro eléctrico saltando', 'Planta 2', 'urgent', 'assigned',
     now() - interval '4 hours', now() - interval '1 hour', '00000000-0000-4000-a000-000000000001'),
    ('00000000-0000-4000-d000-000000000005', '00000000-0000-4000-c000-000000000003', null,
     'Instalación de enchufes', null, 'medium', 'pending',
     null, null, '00000000-0000-4000-a000-000000000001');

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  select '00000000-0000-4000-a000-000000000001', 'create', 'work_order', wo.id,
         jsonb_build_object('code', wo.code)
  from public.work_orders wo;

  -- Asignación (pending → assigned)
  update public.work_orders
    set technician_id = '00000000-0000-4000-b000-000000000001', status = 'assigned'
    where id = '00000000-0000-4000-d000-000000000002';

  -- Cancelación (pending → cancelled)
  update public.work_orders set status = 'cancelled'
    where id = '00000000-0000-4000-d000-000000000005';
end;
$$;

-- Técnico 1 inicia su orden (assigned → in_progress)
do $$
begin
  perform set_config('request.jwt.claims',
    '{"sub":"00000000-0000-4000-a000-000000000002","role":"authenticated"}', true);
  update public.work_orders
    set status = 'in_progress', started_at = now() - interval '30 minutes'
    where id = '00000000-0000-4000-d000-000000000003';
end;
$$;

-- Técnica 2 inicia y completa su orden (assigned → in_progress → completed)
do $$
begin
  perform set_config('request.jwt.claims',
    '{"sub":"00000000-0000-4000-a000-000000000003","role":"authenticated"}', true);
  update public.work_orders
    set status = 'in_progress', started_at = now() - interval '3 hours'
    where id = '00000000-0000-4000-d000-000000000004';
  update public.work_orders
    set status = 'completed', completed_at = now() - interval '1 hour',
        resolution_notes = 'Sustituido diferencial defectuoso.'
    where id = '00000000-0000-4000-d000-000000000004';
end;
$$;
