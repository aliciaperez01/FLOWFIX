-- FlowFix · Datos de ejemplo SOLO PARA DESARROLLO LOCAL (supabase db reset).
-- Nunca ejecutar en producción. Contraseña de todos los usuarios: flow-dev-123
-- (ver supabase/README.md).
--
-- Datos inventados pero verosímiles: empresas de Sevilla y alrededores, CIF con formato y
-- dígito de control válidos pero numeración ficticia, teléfonos 954 000 xxx / 600 000 00x,
-- emails @example.com y direcciones genéricas sin número de portal.
--
-- Fechas relativas a now() (Europe/Madrid): días laborables alrededor de hoy, así siempre hay
-- órdenes en la semana actual, la anterior, la siguiente y el resto del mes.
--
-- Los cambios de estado se hacen como lo haría la aplicación: simulando la sesión de cada
-- usuario (request.jwt.claims), para que los triggers validen transiciones y registren el autor.
-- Única excepción: el trigger work_orders_a_stamp_status_times fija started_at/completed_at
-- = now(); se desactiva SOLO durante el seed para sembrar fechas pasadas realistas. El resto
-- de triggers (transiciones, RN-01…RN-05, historial) sigue activo; RN-03 (no futuras) se cumple.

-- Usuarios 1–3, clientes c000-1..3 y órdenes d000-1..5 conservan ids (los usan los tests).

-- ---------------------------------------------------------------------------
-- Usuarios de auth (1 admin + 12 técnicos)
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
  ('00000000-0000-4000-a000-000000000003'::uuid, 'tecnico2@flow.local', 'Teresa Técnica'),
  ('00000000-0000-4000-a000-000000000004'::uuid, 'tecnico3@flow.local', 'Javier Moreno Díaz'),
  ('00000000-0000-4000-a000-000000000005'::uuid, 'tecnico4@flow.local', 'Lucía Romero Vega'),
  ('00000000-0000-4000-a000-000000000006'::uuid, 'tecnico5@flow.local', 'Manuel Jiménez Ortega'),
  ('00000000-0000-4000-a000-000000000007'::uuid, 'tecnico6@flow.local', 'Carmen Navarro Ruiz'),
  ('00000000-0000-4000-a000-000000000008'::uuid, 'tecnico7@flow.local', 'Rocío Delgado Prieto'),
  ('00000000-0000-4000-a000-000000000009'::uuid, 'tecnico8@flow.local', 'Antonio Gil Serrano'),
  ('00000000-0000-4000-a000-000000000010'::uuid, 'tecnico9@flow.local', 'Pilar Castro Molina'),
  ('00000000-0000-4000-a000-000000000011'::uuid, 'tecnico10@flow.local', 'Francisco Ramos León'),
  ('00000000-0000-4000-a000-000000000012'::uuid, 'tecnico11@flow.local', 'Elena Ortiz Campos'),
  ('00000000-0000-4000-a000-000000000013'::uuid, 'tecnico12@flow.local', 'David Márquez Rubio')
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

-- Factor TOTP verificado del admin (RN-14, #101). SOLO LOCAL: secreto fijo de prueba
-- (base32, ver supabase/README.md) para generar el código en la app de autenticación
-- y en los tests. Nunca en producción.
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, secret, created_at, updated_at)
values (
  '00000000-0000-4000-f000-000000000001', '00000000-0000-4000-a000-000000000001',
  'Local (seed)', 'totp', 'verified', 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', now(), now()
);

-- ---------------------------------------------------------------------------
-- Perfiles y técnicos
-- ---------------------------------------------------------------------------
insert into public.profiles (id, full_name, role) values
  ('00000000-0000-4000-a000-000000000001', 'Ana Admin',             'admin'),
  ('00000000-0000-4000-a000-000000000002', 'Tomás Técnico',         'technician'),
  ('00000000-0000-4000-a000-000000000003', 'Teresa Técnica',        'technician'),
  ('00000000-0000-4000-a000-000000000004', 'Javier Moreno Díaz',    'technician'),
  ('00000000-0000-4000-a000-000000000005', 'Lucía Romero Vega',     'technician'),
  ('00000000-0000-4000-a000-000000000006', 'Manuel Jiménez Ortega', 'technician'),
  ('00000000-0000-4000-a000-000000000007', 'Carmen Navarro Ruiz',   'technician'),
  ('00000000-0000-4000-a000-000000000008', 'Rocío Delgado Prieto',  'technician'),
  ('00000000-0000-4000-a000-000000000009', 'Antonio Gil Serrano',   'technician'),
  ('00000000-0000-4000-a000-000000000010', 'Pilar Castro Molina',   'technician'),
  ('00000000-0000-4000-a000-000000000011', 'Francisco Ramos León',  'technician'),
  ('00000000-0000-4000-a000-000000000012', 'Elena Ortiz Campos',    'technician'),
  ('00000000-0000-4000-a000-000000000013', 'David Márquez Rubio',   'technician');

-- Admin principal (RN-12, #84): la marca solo se asigna desde SQL.
update public.profiles set is_owner = true where id = '00000000-0000-4000-a000-000000000001';

insert into public.technicians (id, profile_id, phone, specialty) values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000002', '600000001', 'Climatización'),
  ('00000000-0000-4000-b000-000000000002', '00000000-0000-4000-a000-000000000003', '600000002', 'Electricidad'),
  ('00000000-0000-4000-b000-000000000003', '00000000-0000-4000-a000-000000000004', '600000003', 'Fontanería'),
  ('00000000-0000-4000-b000-000000000004', '00000000-0000-4000-a000-000000000005', '600000004', 'Ascensores'),
  ('00000000-0000-4000-b000-000000000005', '00000000-0000-4000-a000-000000000006', '600000005', 'Calefacción'),
  ('00000000-0000-4000-b000-000000000006', '00000000-0000-4000-a000-000000000007', '600000006', 'Telecomunicaciones'),
  ('00000000-0000-4000-b000-000000000007', '00000000-0000-4000-a000-000000000008', '600000007', 'Climatización'),
  ('00000000-0000-4000-b000-000000000008', '00000000-0000-4000-a000-000000000009', '600000008', 'Electricidad'),
  ('00000000-0000-4000-b000-000000000009', '00000000-0000-4000-a000-000000000010', '600000009', 'Fontanería'),
  ('00000000-0000-4000-b000-000000000010', '00000000-0000-4000-a000-000000000011', '600000010', 'Mantenimiento general'),
  ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-a000-000000000012', '600000011', 'Calefacción'),
  ('00000000-0000-4000-b000-000000000012', '00000000-0000-4000-a000-000000000013', '600000012', 'Telecomunicaciones');

-- ---------------------------------------------------------------------------
-- Turnos (#63, F-TEC-3/4): semana tipo de 5 días (2 libres) por técnico.
-- Técnicos 1–6: mañana de lunes a viernes (sus órdenes del seed son en días laborables).
-- Técnicos 7–10: tarde con descansos rotados; 11–12: mañana con fin de semana.
-- Cobertura: mañana y tarde los 7 días (al menos 2 técnicos por franja y día).
-- ---------------------------------------------------------------------------
insert into public.technician_shifts (technician_id, weekday, shift)
select ('00000000-0000-4000-b000-' || lpad(p.tech::text, 12, '0'))::uuid, d.weekday, p.shift::public.shift_kind
from (values
  (1, 'morning', '{6,7}'::int[]),
  (2, 'morning', '{6,7}'),
  (3, 'morning', '{6,7}'),
  (4, 'morning', '{6,7}'),
  (5, 'morning', '{6,7}'),
  (6, 'morning', '{6,7}'),
  (7, 'afternoon', '{1,2}'),
  (8, 'afternoon', '{3,4}'),
  (9, 'afternoon', '{5,6}'),
  (10, 'afternoon', '{7,1}'),
  (11, 'morning', '{1,2}'),
  (12, 'morning', '{4,5}')
) as p(tech, shift, rest)
cross join generate_series(1, 7) as d(weekday)
where d.weekday <> all (p.rest);

-- Excepciones de ejemplo (semana siguiente y la otra), en técnicos sin órdenes del seed.
-- Técnica 11: permiso el miércoles y turno extra de mañana el lunes (sigue con 2 libres).
-- Técnico 12: vacaciones lunes y martes de dentro de dos semanas.
insert into public.shift_exceptions (technician_id, date, kind, shift, reason, created_by)
select ('00000000-0000-4000-b000-' || lpad(e.tech::text, 12, '0'))::uuid,
       date_trunc('week', now() at time zone 'Europe/Madrid')::date + e.day_offset,
       e.kind::public.shift_exception_kind, e.shift::public.shift_kind, e.reason,
       '00000000-0000-4000-a000-000000000001'
from (values
  (11, 9, 'off', null, 'Permiso'),
  (11, 7, 'extra', 'morning', null),
  (12, 14, 'off', null, 'Vacaciones'),
  (12, 15, 'off', null, 'Vacaciones')
) as e(tech, day_offset, kind, shift, reason)
order by e.kind desc;

-- ---------------------------------------------------------------------------
-- Clientes (25)
-- ---------------------------------------------------------------------------
insert into public.clients (id, name, tax_id, contact_name, email, phone, address) values
  ('00000000-0000-4000-c000-000000000001', 'Talleres Guadalquivir S.L.', 'B00000001', 'Luis Ruiz',
   'luis@example.com', '954000001', 'C/ Ejemplo 1, Sevilla'),
  ('00000000-0000-4000-c000-000000000002', 'Clínica Triana', 'B00000002', 'Marta Gil',
   'marta@example.com', '954000002', 'C/ Ejemplo 2, Sevilla'),
  ('00000000-0000-4000-c000-000000000003', 'Hotel Macarena', 'B00000003', 'Pablo Sanz',
   'pablo@example.com', '954000003', 'C/ Ejemplo 3, Sevilla'),
  ('00000000-0000-4000-c000-000000000004', 'Comunidad de Propietarios Edificio Los Remedios', 'H41900135',
   'Rosario Márquez', 'administracion.losremedios@example.com', '954000104', 'Barrio de Los Remedios s/n, Sevilla'),
  ('00000000-0000-4000-c000-000000000005', 'Colegio Nuestra Señora del Rocío', 'R4190027E',
   'Francisco Delgado', 'secretaria@colegio-rocio.example.com', '954000105', 'Av. de la Educación s/n, Bormujos'),
  ('00000000-0000-4000-c000-000000000006', 'Restaurante La Alameda S.L.', 'B41900317',
   'Elena Castro', 'elena@laalameda.example.com', '954000106', 'Zona Alameda de Hércules s/n, Sevilla'),
  ('00000000-0000-4000-c000-000000000007', 'Hotel Puerta de Triana S.A.', 'A41900457',
   'Sergio Herrera', 'mantenimiento@hotelpuertatriana.example.com', '954000107', 'Barrio de Triana s/n, Sevilla'),
  ('00000000-0000-4000-c000-000000000008', 'Clínica Dental Nervión S.L.', 'B41900580',
   'Isabel Molina', 'isabel@dentalnervion.example.com', '954000108', 'Zona Nervión s/n, Sevilla'),
  ('00000000-0000-4000-c000-000000000009', 'Residencia de Mayores Aljarafe S.L.', 'B41900622',
   'Antonio Gómez', 'direccion@residencia-aljarafe.example.com', '954000109', 'Urbanización El Aljarafe s/n, Mairena del Aljarafe'),
  ('00000000-0000-4000-c000-000000000010', 'Talleres Mecánicos Dos Hermanas S.L.', 'B41900762',
   'José Manuel Rivas', 'taller@tmdoshermanas.example.com', '954000110', 'Polígono Industrial s/n, Dos Hermanas'),
  ('00000000-0000-4000-c000-000000000011', 'Panadería Hermanos Lora S.L.', 'B41900804',
   'Dolores Lora', 'pedidos@panaderialora.example.com', '954000111', 'C/ Mayor s/n, Alcalá de Guadaíra'),
  ('00000000-0000-4000-c000-000000000012', 'Gimnasio Sevilla Este S.L.', 'B41900945',
   'Raúl Fernández', 'raul@gimnasiosevillaeste.example.com', '954000112', 'Barrio de Sevilla Este s/n, Sevilla'),
  ('00000000-0000-4000-c000-000000000013', 'Comunidad de Propietarios Parque Alcosa', 'H41901075',
   'Carmen Ortiz', 'cp.alcosa@example.com', '954000113', 'Barrio Parque Alcosa s/n, Sevilla'),
  ('00000000-0000-4000-c000-000000000014', 'Supermercados La Campana S.L.', 'B41901117',
   'Miguel Ángel Prieto', 'mantenimiento@lacampana-super.example.com', '954000114', 'Av. de Andalucía s/n, La Rinconada'),
  ('00000000-0000-4000-c000-000000000015', 'Centro Médico Bormujos S.L.', 'B41901257',
   'Laura Benítez', 'laura@cmbormujos.example.com', '954000115', 'Zona Centro s/n, Bormujos'),
  ('00000000-0000-4000-c000-000000000016', 'Hostal Santa Cruz S.L.', 'B41901398',
   'Manuel Vargas', 'reservas@hostalsantacruz.example.com', '954000116', 'Barrio de Santa Cruz s/n, Sevilla'),
  ('00000000-0000-4000-c000-000000000017', 'Colegio Altair Mairena S.Coop.And.', 'F41901422',
   'Pilar Rodríguez', 'administracion@colegioaltair.example.com', '954000117', 'Camino del Colegio s/n, Mairena del Alcor'),
  ('00000000-0000-4000-c000-000000000018', 'Bodegas El Aljarafe S.L.', 'B41901562',
   'Juan Carlos Muñoz', 'jcmunoz@bodegasaljarafe.example.com', '954000118', 'Carretera Comarcal s/n, Umbrete'),
  ('00000000-0000-4000-c000-000000000019', 'Farmacia Ortiz C.B.', 'E41901604',
   'Beatriz Ortiz', 'farmacia.ortiz@example.com', '954000119', 'Plaza del Ayuntamiento s/n, Camas'),
  ('00000000-0000-4000-c000-000000000020', 'Asociación Vecinal Pino Montano', 'G41901745',
   'Rafael León', 'av.pinomontano@example.com', '954000120', 'Barrio Pino Montano s/n, Sevilla'),
  ('00000000-0000-4000-c000-000000000021', 'Oficinas Cartuja Business S.L.', 'B41901885',
   'Cristina Serrano', 'facility@cartujabusiness.example.com', '954000121', 'Isla de la Cartuja s/n, Sevilla'),
  ('00000000-0000-4000-c000-000000000022', 'Mesón del Río S.L.', 'B41901919',
   'Alberto Campos', 'alberto@mesondelrio.example.com', '954000122', 'Paseo del Río s/n, Coria del Río'),
  ('00000000-0000-4000-c000-000000000023', 'Hacienda Olivares Hotel Rural S.L.', 'B41902057',
   'Inmaculada Reyes', 'info@haciendaolivares.example.com', '954000123', 'Camino Rural s/n, Olivares'),
  ('00000000-0000-4000-c000-000000000024', 'Lavandería Industrial Utrera S.L.', 'B41902198',
   'David Sánchez', 'produccion@lavanderiautrera.example.com', '954000124', 'Polígono Industrial s/n, Utrera'),
  ('00000000-0000-4000-c000-000000000025', 'Escuela Infantil Los Girasoles S.L.', 'B41902230',
   'Nuria Domínguez', 'direccion@losgirasoles.example.com', '954000125', 'C/ de las Flores s/n, Tomares');

-- ---------------------------------------------------------------------------
-- Auxiliares temporales (solo existen durante la sesión del seed)
-- ---------------------------------------------------------------------------
-- n-ésimo día laborable desde hoy (Europe/Madrid). wd(0) = hoy, o el lunes si hoy es fin de semana.
create function pg_temp.wd(n int) returns date
language plpgsql
as $$
declare
  d date := (now() at time zone 'Europe/Madrid')::date;
  k int := abs(n);
  step int := case when n < 0 then -1 else 1 end;
begin
  if n >= 0 then
    while extract(isodow from d) > 5 loop d := d + 1; end loop;
  end if;
  while k > 0 loop
    d := d + step;
    if extract(isodow from d) <= 5 then k := k - 1; end if;
  end loop;
  return d;
end;
$$;

-- Primer día de un bloque de 1 + span días laborables seguidos dentro de una misma semana
-- (lunes a viernes), a partir de wd(n): si el bloque cruzaría el fin de semana, se adelanta
-- dentro de esa semana. Así las órdenes de varios días caen todas en días con turno (RN-09, #64).
create function pg_temp.wd_block(n int, span int) returns date
language sql
as $$
  select d - greatest(extract(isodow from d)::int + span - 5, 0)
  from (select pg_temp.wd(n) as d) x
$$;

-- Inicio de una orden en curso «hace rel horas», ajustado al turno de mañana (07:00–15:00) del
-- día laborable de hoy (wd(0)) para que quepa con su duración aunque el seed se cargue de
-- noche o en fin de semana (RN-09, #64).
create function pg_temp.in_shift_ago(rel numeric, dur numeric) returns timestamptz
language sql
as $$
  select least(
    greatest(date_trunc('minute', now()) - rel * interval '1 hour',
             (pg_temp.wd(0) + time '07:00') at time zone 'Europe/Madrid'),
    (pg_temp.wd(0) + time '15:00') at time zone 'Europe/Madrid' - dur * interval '1 hour')
$$;

-- Día de la orden 4 (completada por la técnica 2, turno de mañana lunes–viernes): el día
-- laborable más reciente de la semana en curso (lunes–domingo, Europe/Madrid) cuya franja
-- 09:00–12:00 ya terminó. Si no hay ninguno (lunes antes de las 12:00), el propio lunes: se
-- completa antes de lo previsto (pg_temp.done_started), así el gráfico «Ganancias vs
-- completadas» tiene al menos una completada en la semana a cualquier hora (#64).
create function pg_temp.done_day() returns date
language plpgsql
as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
  mon date := today - (extract(isodow from today)::int - 1);
  d date := today;
begin
  while d >= mon loop
    if extract(isodow from d) <= 5 and (d + time '12:00') at time zone 'Europe/Madrid' <= now() then
      return d;
    end if;
    d := d - 1;
  end loop;
  return mon;
end;
$$;

-- Inicio real de la orden 4: 5 min tras lo previsto, nunca futuro ni anterior al lunes.
create function pg_temp.done_started(p_start timestamptz) returns timestamptz
language sql
as $$
  select least(p_start + interval '5 minutes',
               greatest(now() - interval '20 minutes',
                        date_trunc('week', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid'))
$$;

-- Plan de órdenes 6–62. off = día laborable relativo (null = sin fecha); rel = horas antes de
-- now() para las que están en curso hoy; span = días laborables extra (órdenes de varios días).
-- tech = n.º de técnico (b000-…), null = sin asignar. status = estado final.
create temp table seed_orders (
  n int, client int, tech int, title text, description text,
  priority public.work_order_priority, status public.work_order_status,
  off int, hh time, dur numeric, span int, rel numeric, notes text
);

insert into seed_orders values
  -- Completadas (días laborables pasados)
  ( 6,  7, 1, 'Revisión de enfriadora en cubierta', 'Ruido anómalo en compresor 2', 'medium', 'completed', -9, '09:00', 3, 0, null, 'Ajustado soporte antivibratorio y revisadas presiones.'),
  ( 7,  8, 2, 'Sustitución de luminarias en gabinetes', null, 'low', 'completed', -9, '10:00', 2, 0, null, 'Cambiadas 6 pantallas por LED.'),
  ( 8,  4, 4, 'Mantenimiento trimestral de ascensor', null, 'medium', 'completed', -8, '09:00', 2, 0, null, 'Mantenimiento según contrato. Sin incidencias.'),
  ( 9,  6, 3, 'Fuga en desagüe de cámara frigorífica', 'Charco bajo la cámara', 'high', 'completed', -8, '12:00', 2, 0, null, 'Sustituida junta del desagüe.'),
  (10,  9, 5, 'Purgado de radiadores planta baja', null, 'low', 'completed', -7, '09:30', 2, 0, null, 'Purgados 14 radiadores y ajustada presión.'),
  (11, 10, 2, 'Revisión de cuadro general', null, 'medium', 'completed', -7, '08:00', 3, 0, null, 'Reapretadas conexiones; termografía correcta.'),
  (12, 11, 1, 'Avería de cámara de conservación', 'Temperatura a 12 °C', 'urgent', 'completed', -6, '07:30', 2, 0, null, 'Sustituido ventilador del evaporador.'),
  (13, 13, 3, 'Bajante comunitaria obstruida', 'Afecta a bajos B y C', 'high', 'completed', -6, '11:00', 3, 0, null, 'Desatasco con máquina y limpieza de arqueta.'),
  (14, 16, 1, 'Limpieza de filtros de splits', null, 'low', 'completed', -5, '09:00', 4, 0, null, 'Limpiados 18 equipos.'),
  (15, 21, 6, 'Ampliación de puntos de red', '8 puestos en planta 1', 'medium', 'completed', -5, '10:00', 4, 0, null, 'Instalados y certificados 8 puntos Cat6.'),
  (16, 15, 2, 'Prueba de carga del grupo electrógeno', null, 'medium', 'completed', -4, '09:00', 2, 0, null, 'Prueba correcta durante 45 minutos.'),
  (17,  5, 1, 'Recarga de gas en aulas', 'Aulas 3 y 4 no enfrían', 'medium', 'completed', -3, '12:00', 3, 0, null, 'Localizada microfuga, reparada y recargado R32.'),
  (18, 14, 3, 'Sustitución de termo eléctrico', null, 'medium', 'completed', -2, '09:00', 2, 0, null, 'Instalado termo de 80 L.'),
  (19, 12, 2, 'Iluminación de emergencia sin batería', null, 'high', 'completed', -2, '12:00', 2, 0, null, 'Sustituidas 5 baterías de emergencia.'),
  (20, 23, 1, 'Instalación de bomba de calor', 'Obra de varios días en zona de huéspedes', 'medium', 'completed', -4, '08:00', 10, 2, null, 'Instalación terminada y puesta en marcha.'),
  (21, 19, 4, 'Puerta de ascensor no cierra', 'Personas mayores sin acceso', 'urgent', 'completed', -1, '08:30', 2, 0, null, 'Ajustado operador de puerta y cambiada fotocélula.'),
  (22, 22, 3, 'Sifón de fregadero industrial', null, 'low', 'completed', -1, '13:00', 1, 0, null, 'Cambiado sifón.'),
  -- En curso
  (23, 25, 1, 'Climatizador de aulas no arranca', null, 'high', 'in_progress', null, null, 3, 0, 2, null),
  (24, 18, 2, 'Cableado de nave de embotellado', 'Obra de varios días', 'medium', 'in_progress', 0, '08:00', 10, 2, null, null),
  (25, 20, 6, 'Antena colectiva sin señal', null, 'medium', 'in_progress', null, null, 2, 0, 1, null),
  (26, 24, 5, 'Caldera industrial con presión baja', 'Producción parada', 'urgent', 'in_progress', null, null, 4, 0, 3, null),
  -- Asignadas (hoy, próximas y dos vencidas sin iniciar)
  (27,  2, 1, 'Revisión de climatización de quirófano', null, 'high', 'assigned', 0, '13:00', 2, 0, null, null),
  (28,  7, 2, 'Revisión de alumbrado del parking', null, 'medium', 'assigned', 1, '09:00', 3, 0, null, null),
  (29,  9, 1, 'Mantenimiento de fan-coils', null, 'medium', 'assigned', 1, '12:00', 3, 0, null, null),
  (30, 13, 4, 'Inspección periódica de ascensor', null, 'medium', 'assigned', 1, '10:00', 2, 0, null, null),
  (31,  6, 3, 'Revisión de grifería en cocina', null, 'low', 'assigned', 2, '09:00', 2, 0, null, null),
  (32, 17, 1, 'Revisión de climatización del comedor', null, 'medium', 'assigned', 2, '11:00', 2, 0, null, null),
  (33,  3, 2, 'Cuadro de habitaciones planta 4', 'Sin luz en 6 habitaciones', 'urgent', 'assigned', 0, '09:00', 2, 0, null, null),
  (34,  8, 1, 'Split de recepción gotea', null, 'high', 'assigned', 2, '13:00', 2, 0, null, null),
  (35, 10, 3, 'Instalación de lavamanos en taller', null, 'low', 'assigned', 3, '09:00', 3, 0, null, null),
  (36, 11, 2, 'Toma de corriente del horno', 'Salta el diferencial al encender', 'high', 'assigned', 3, '08:00', 2, 0, null, null),
  (37, 15, 1, 'Mantenimiento preventivo de VRV', null, 'medium', 'assigned', 3, '10:00', 4, 0, null, null),
  (38, 21, 6, 'Configuración de centralita IP', null, 'low', 'assigned', 4, '10:00', 3, 0, null, null),
  (39,  4, 1, 'Extractores de garaje ruidosos', null, 'medium', 'assigned', 4, '09:00', 2, 0, null, null),
  (40, 12, 3, 'Fuga en vestuarios', null, 'high', 'assigned', 4, '12:00', 2, 0, null, null),
  (41, 16, 2, 'Revisión de instalación eléctrica (OCA)', null, 'medium', 'assigned', 5, '09:00', 4, 0, null, null),
  (42,  5, 1, 'Renovación de climatización de biblioteca', 'Obra de varios días', 'medium', 'assigned', 6, '08:00', 10, 2, null, null),
  (43, 14, 4, 'Mantenimiento de ascensor de carga', null, 'low', 'assigned', 7, '09:00', 3, 0, null, null),
  (44, 19, 3, 'Revisión de acometida de agua', null, 'low', 'assigned', 8, '11:00', 2, 0, null, null),
  (45, 22, 2, 'Conexión eléctrica de campana extractora', null, 'medium', 'assigned', 9, '09:00', 2, 0, null, null),
  (46, 23, 1, 'Revisión de bomba de calor', null, 'low', 'assigned', 12, '10:00', 2, 0, null, null),
  (47,  9, 5, 'Revisión anual de calderas', 'Dos días: edificio A y B', 'medium', 'assigned', 10, '08:00', 10, 1, null, null),
  (48,  1, 3, 'Fuga en circuito de lavado de vehículos', null, 'urgent', 'assigned', -1, '13:00', 2, 0, null, null),
  (49, 25, 2, 'Luces del patio intermitentes', null, 'low', 'assigned', -2, '10:00', 1, 0, null, null),
  (50, 18, 3, 'Válvula de llenado del depósito de agua', null, 'medium', 'assigned', 15, '09:00', 2, 0, null, null),
  -- Pendientes (sin técnico)
  (51, 20, null, 'Revisión de porteros automáticos', null, 'medium', 'pending', 1, '10:00', 2, 0, null, null),
  (52, 24, null, 'Calefacción de oficinas no enciende', null, 'urgent', 'pending', 0, '12:00', 2, 0, null, null),
  (53,  2, null, 'Toma eléctrica para equipo de rayos', null, 'high', 'pending', 3, '09:00', 3, 0, null, null),
  (54,  6, null, 'Revisión de terraza climatizada', 'Antes de la temporada', 'low', 'pending', null, null, null, 0, null, null),
  (55, 13, null, 'Portero automático sin audio', null, 'medium', 'pending', 5, '11:00', 1, 0, null, null),
  (56, 17, null, 'Cambio de radiadores en aulas', null, 'low', 'pending', 14, '09:00', 4, 0, null, null),
  -- Canceladas
  (57, 11, null, 'Revisión de horno de convección', 'El cliente lo resuelve con el fabricante', 'low', 'cancelled', 2, '09:00', 2, 0, null, null),
  (58,  7, 4, 'Revisión de montacargas', 'Aplazada por el cliente', 'medium', 'cancelled', 3, '12:00', 2, 0, null, null),
  (59, 21, null, 'Cableado de sala de reuniones', null, 'low', 'cancelled', null, null, null, 0, null, null),
  (60, 10, 5, 'Purgado de circuito de calefacción', null, 'low', 'cancelled', -3, '09:00', 2, 0, null, null),
  -- Fin de semana (recargo del 25 %, RN-10, #66). Fechas fijadas abajo (sábado anterior y siguiente);
  -- técnicos de tarde que trabajan el sábado (8: libra mié–jue; 7: libra lun–mar).
  (61, 22, 8, 'Avería de cámara frigorífica en sábado', 'Servicio de urgencia en fin de semana', 'urgent', 'completed', null, '16:00', 3, 0, null, 'Sustituido presostato y recuperada la temperatura.'),
  (62,  3, 7, 'Revisión de climatización del salón de eventos', 'Antes de un evento del domingo', 'high', 'assigned', null, '16:00', 2, 0, null, null);

-- Tipo de cada orden (#53), coherente con el título.
alter table seed_orders add column type public.work_order_type not null default 'other';
update seed_orders set type = case
  when n in (6, 10, 12, 14, 17, 20, 23, 26, 27, 29, 32, 34, 37, 42, 46, 47, 52, 54, 56, 60, 61, 62) then 'hvac'
  when n in (7, 11, 16, 19, 24, 28, 33, 36, 41, 45, 49, 53) then 'electrical'
  when n in (9, 13, 18, 22, 31, 35, 40, 44, 48, 50) then 'plumbing'
  when n in (15, 25, 38, 51, 55, 59) then 'telecom'
  when n in (8, 21, 30, 39, 43, 58) then 'maintenance'
  else 'other'
end::public.work_order_type;

alter table seed_orders add column id uuid, add column tech_id uuid,
  add column s_start timestamptz, add column s_end timestamptz;

update seed_orders set
  id      = ('00000000-0000-4000-d000-' || lpad(n::text, 12, '0'))::uuid,
  tech_id = case when tech is null then null
                 else ('00000000-0000-4000-b000-' || lpad(tech::text, 12, '0'))::uuid end,
  s_start = case
    when rel is not null then pg_temp.in_shift_ago(rel, dur)
    when off is not null and span > 0 then (pg_temp.wd_block(off, span) + hh) at time zone 'Europe/Madrid'
    when off is not null then (pg_temp.wd(off) + hh) at time zone 'Europe/Madrid'
  end;

update seed_orders set s_end = case
  when s_start is null then null
  -- Fin dentro del turno de mañana de los técnicos 1–6 (07:00–15:00, #63/#65).
  -- Varios días: del primer día del bloque al último (mismo lunes–viernes, sin fin de semana).
  when span > 0 then (pg_temp.wd_block(off, span) + span + time '15:00') at time zone 'Europe/Madrid'
  else s_start + dur * interval '1 hour'
end;

-- Órdenes de fin de semana (#66): sábado de la semana anterior (61, ya completada) y sábado de la
-- semana siguiente (62), en el turno de tarde (14:00–22:00) de su técnico (RN-09).
update seed_orders s set
  s_start = (d.day + s.hh) at time zone 'Europe/Madrid',
  s_end   = (d.day + s.hh) at time zone 'Europe/Madrid' + s.dur * interval '1 hour'
from (values
  (61, date_trunc('week', now() at time zone 'Europe/Madrid')::date - 2),
  (62, date_trunc('week', now() at time zone 'Europe/Madrid')::date + 12)
) as d(n, day)
where s.n = d.n;

-- ---------------------------------------------------------------------------
-- Órdenes de trabajo
-- ---------------------------------------------------------------------------
alter table public.work_orders disable trigger work_orders_a_stamp_status_times;

-- Admin: alta (como pending o assigned), cancelaciones y registro de actividad.
do $$
declare
  v_admin constant uuid := '00000000-0000-4000-a000-000000000001';
begin
  perform set_config('request.jwt.claims',
    '{"sub":"00000000-0000-4000-a000-000000000001","role":"authenticated","aal":"aal2"}', true);

  -- Órdenes originales 1–5 (ids estables para los tests). Las que tienen técnico caen dentro de su
  -- turno de mañana (07:00–15:00, lunes a viernes; RN-09, #64).
  insert into public.work_orders
    (id, client_id, technician_id, title, description, priority, type, status,
     scheduled_start, scheduled_end, created_by)
  values
    ('00000000-0000-4000-d000-000000000001', '00000000-0000-4000-c000-000000000001', null,
     'Revisión de caldera', 'Revisión anual', 'medium', 'hvac', 'pending',
     now() + interval '1 day', now() + interval '1 day 2 hours', v_admin),
    ('00000000-0000-4000-d000-000000000002', '00000000-0000-4000-c000-000000000002', null,
     'Avería de aire acondicionado', 'No enfría en consulta 3', 'high', 'hvac', 'pending',
     (pg_temp.wd(1) + time '09:00') at time zone 'Europe/Madrid',
     (pg_temp.wd(1) + time '11:00') at time zone 'Europe/Madrid', v_admin),
    ('00000000-0000-4000-d000-000000000003', '00000000-0000-4000-c000-000000000001',
     '00000000-0000-4000-b000-000000000001',
     'Mantenimiento de climatización', null, 'low', 'hvac', 'assigned',
     pg_temp.in_shift_ago(1, 2), pg_temp.in_shift_ago(1, 2) + interval '2 hours', v_admin),
    ('00000000-0000-4000-d000-000000000004', '00000000-0000-4000-c000-000000000003',
     '00000000-0000-4000-b000-000000000002',
     'Cuadro eléctrico saltando', 'Planta 2', 'urgent', 'electrical', 'assigned',
     (pg_temp.done_day() + time '09:00') at time zone 'Europe/Madrid',
     (pg_temp.done_day() + time '12:00') at time zone 'Europe/Madrid', v_admin),
    ('00000000-0000-4000-d000-000000000005', '00000000-0000-4000-c000-000000000003', null,
     'Instalación de enchufes', null, 'medium', 'electrical', 'pending',
     null, null, v_admin);

  -- Órdenes 6–62. created_at: unos días antes de la fecha prevista (o de hoy).
  insert into public.work_orders
    (id, client_id, technician_id, title, description, priority, type, status,
     scheduled_start, scheduled_end, created_by, created_at)
  select
    s.id, ('00000000-0000-4000-c000-' || lpad(s.client::text, 12, '0'))::uuid, s.tech_id,
    s.title, s.description, s.priority, s.type,
    case when s.tech_id is null then 'pending' else 'assigned' end::public.work_order_status,
    s.s_start, s.s_end, v_admin,
    least(coalesce(s.s_start, now()), now()) - ((s.n % 5) + 1) * interval '1 day'
  from seed_orders s
  order by s.n;

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details, created_at)
  select v_admin, 'create', 'work_order', wo.id, jsonb_build_object('code', wo.code), wo.created_at
  from public.work_orders wo;

  -- Asignación (pending → assigned)
  update public.work_orders
    set technician_id = '00000000-0000-4000-b000-000000000001', status = 'assigned'
    where id = '00000000-0000-4000-d000-000000000002';

  -- Cancelaciones (pending/assigned → cancelled)
  update public.work_orders set status = 'cancelled'
    where id = '00000000-0000-4000-d000-000000000005'
       or id in (select id from seed_orders where status = 'cancelled');

  insert into public.activity_logs (actor_id, action, entity_type, entity_id, details)
  select v_admin, 'cancel', 'work_order', s.id, jsonb_build_object('code', wo.code)
  from seed_orders s join public.work_orders wo on wo.id = s.id
  where s.status = 'cancelled';
end;
$$;

-- Cada técnico inicia y completa sus órdenes (assigned → in_progress → completed).
do $$
declare
  t record;
begin
  for t in
    select tc.id as tech_id, tc.profile_id from public.technicians tc order by tc.id
  loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', t.profile_id, 'role', 'authenticated')::text, true);

    -- Originales: orden 3 en curso (técnico 1); orden 4 completada (técnica 2).
    update public.work_orders
      set status = 'in_progress', started_at = least(scheduled_start + interval '30 minutes', now())
      where id = '00000000-0000-4000-d000-000000000003' and technician_id = t.tech_id;
    update public.work_orders
      set status = 'in_progress', started_at = pg_temp.done_started(scheduled_start)
      where id = '00000000-0000-4000-d000-000000000004' and technician_id = t.tech_id;
    update public.work_orders
      set status = 'completed', completed_at = least(scheduled_end - interval '10 minutes', now()),
          resolution_notes = 'Sustituido diferencial defectuoso.'
      where id = '00000000-0000-4000-d000-000000000004' and technician_id = t.tech_id;

    -- Inicio: unos minutos después de la hora prevista (nunca futuro).
    update public.work_orders wo
      set status = 'in_progress',
          started_at = least(s.s_start + ((s.n % 3) * 10 + 5) * interval '1 minute', now())
      from seed_orders s
      where wo.id = s.id and s.tech_id = t.tech_id
        and s.status in ('in_progress', 'completed');

    -- Cierre: poco antes del fin previsto.
    update public.work_orders wo
      set status = 'completed',
          completed_at = s.s_end - ((s.n % 3) * 10) * interval '1 minute',
          resolution_notes = s.notes
      from seed_orders s
      where wo.id = s.id and s.tech_id = t.tech_id and s.status = 'completed';
  end loop;
end;
$$;

alter table public.work_orders enable trigger work_orders_a_stamp_status_times;

-- ---------------------------------------------------------------------------
-- Avisos (#67, F-NOT-1): los crea el trigger work_orders_notify_assigned al asignar.
-- Se fechan poco después del alta de la orden y se marcan leídos los de órdenes ya
-- empezadas, completadas o canceladas y los de hace más de una semana; el resto queda sin leer.
-- ---------------------------------------------------------------------------
update public.notifications n
  set created_at = least(wo.created_at + interval '10 minutes', now())
  from public.work_orders wo
  where wo.id = n.work_order_id;

update public.notifications n
  set read_at = least(n.created_at + interval '2 hours', now())
  from public.work_orders wo
  where wo.id = n.work_order_id
    and (wo.status in ('in_progress', 'completed', 'cancelled')
         or n.created_at < now() - interval '7 days');

-- ---------------------------------------------------------------------------
-- Servicios, presupuestos y líneas de servicio (#49). Solo admin (RN-07).
-- Las líneas son copia congelada del servicio (RN-08). Ids: servicios e000-…, presupuestos f000-…
-- Se insertan directamente (como las órdenes) para no crear órdenes nuevas: los presupuestos
-- aceptados se enlazan a órdenes ya sembradas del mismo cliente.
-- Los triggers de integridad (#56) impiden crear presupuestos fuera de draft y líneas en
-- órdenes completed: el bloque se ejecuta en modo réplica (sin triggers, solo propietario).
-- ---------------------------------------------------------------------------
set session_replication_role = replica;

insert into public.services (id, name, description, unit_price_cents, vat_rate, is_active, created_at)
select
  ('00000000-0000-4000-e000-' || lpad(v.n::text, 12, '0'))::uuid, v.name, v.description, v.price,
  21, v.active, now() - interval '60 days'
from (values
  ( 1, 'Desplazamiento y diagnóstico', 'Visita, diagnóstico y primera hora en Sevilla capital', 4500, true),
  ( 2, 'Mano de obra oficial (hora)', null, 3800, true),
  ( 3, 'Mano de obra ayudante (hora)', null, 2600, true),
  ( 4, 'Mantenimiento preventivo de split', 'Limpieza de filtros, batería y bandeja de condensados', 6500, true),
  ( 5, 'Recarga de gas R32 (kg)', 'Incluye prueba de estanqueidad', 5500, true),
  ( 6, 'Desatasco con máquina', 'Hasta 15 m de tubería', 12000, true),
  ( 7, 'Sustitución de termo eléctrico 80 L', 'Termo, montaje y retirada del antiguo', 42000, true),
  ( 8, 'Revisión de cuadro eléctrico', 'Reapriete, termografía y prueba de diferenciales', 9000, true),
  ( 9, 'Punto de red Cat6 certificado', 'Cableado, toma y certificación', 7500, true),
  (10, 'Sustitución de luminaria LED', 'Pantalla LED 60×60 incluida', 4800, true),
  (11, 'Cambio de bombín de seguridad', 'Bombín antibumping con 5 llaves', 8500, true),
  (12, 'Visita de mantenimiento de ascensor', 'Según contrato de mantenimiento', 15000, true),
  (13, 'Recarga de gas R22 (kg)', 'Gas descatalogado: ya no se ofrece', 9500, false)
) as v(n, name, description, price, active);

insert into public.activity_logs (actor_id, action, entity_type, entity_id, details, created_at)
select '00000000-0000-4000-a000-000000000001', 'create', 'service', s.id,
       jsonb_build_object('name', s.name, 'unit_price_cents', s.unit_price_cents, 'vat_rate', s.vat_rate),
       s.created_at
from public.services s;
insert into public.activity_logs (actor_id, action, entity_type, entity_id, details, created_at)
select '00000000-0000-4000-a000-000000000001', 'deactivate', 'service', s.id,
       jsonb_build_object('name', s.name, 'is_active', false), now() - interval '20 days'
from public.services s where not s.is_active;

-- Líneas de las órdenes: todas las completadas y parte de las demás. (orden, servicio, cantidad)
create temp table seed_wo_lines (o int, s int, qty numeric, pos int);
insert into seed_wo_lines values
  ( 4, 1, 1, 1), ( 4, 8, 1, 2), ( 4, 2, 1.5, 3),
  ( 6, 1, 1, 1), ( 6, 2, 3, 2),
  ( 7, 10, 6, 1), ( 7, 2, 2, 2),
  ( 8, 12, 1, 1),
  ( 9, 1, 1, 1), ( 9, 2, 2, 2),
  (10, 2, 2, 1), (10, 3, 2, 2),
  (11, 8, 1, 1), (11, 2, 3, 2),
  (12, 1, 1, 1), (12, 2, 2, 2), (12, 3, 2, 3),
  (13, 6, 1, 1), (13, 2, 3, 2),
  (14, 4, 18, 1),
  (15, 9, 8, 1),
  (16, 1, 1, 1), (16, 2, 2, 2),
  (17, 1, 1, 1), (17, 5, 2.5, 2), (17, 2, 3, 3),
  (18, 7, 1, 1), (18, 2, 2, 2),
  (19, 1, 1, 1), (19, 2, 2, 2),
  (20, 1, 1, 1), (20, 2, 30, 2), (20, 3, 30, 3),
  (21, 12, 1, 1), (21, 2, 2, 2),
  (22, 1, 1, 1), (22, 2, 1, 2),
  (23, 1, 1, 1), (23, 2, 3, 2),
  (27, 2, 2, 1),
  (28, 2, 3, 1), (28, 10, 4, 2),
  (33, 8, 1, 1), (33, 2, 2, 2),
  (42, 1, 1, 1), (42, 2, 24, 2), (42, 3, 24, 3), (42, 4, 6, 4),
  (47, 1, 1, 1), (47, 2, 8, 2),
  (51, 1, 1, 1),
  (53, 2, 3, 1),
  (61, 1, 1, 1), (61, 2, 2, 2),
  (62, 4, 3, 1), (62, 2, 1, 2);

insert into public.work_order_lines
  (work_order_id, service_id, description, quantity, unit_price_cents, vat_rate, position, created_at)
select
  wo.id, sv.id, sv.name, l.qty, sv.unit_price_cents, sv.vat_rate, l.pos, wo.created_at
from seed_wo_lines l
join public.work_orders wo on wo.id = ('00000000-0000-4000-d000-' || lpad(l.o::text, 12, '0'))::uuid
join public.services sv on sv.id = ('00000000-0000-4000-e000-' || lpad(l.s::text, 12, '0'))::uuid;

-- Presupuestos (15): 4 borradores, 4 enviados, 4 aceptados, 3 rechazados.
-- age = días antes de hoy en que se creó; los aceptados toman la fecha de su orden (order_n).
create temp table seed_quotes (
  n int, client int, status public.quote_status, age int, order_n int, from_draft boolean, notes text
);
insert into seed_quotes values
  ( 1, 23, 'accepted', null, 20, false, 'Instalación de bomba de calor en zona de huéspedes'),
  ( 2, 21, 'accepted', null, 15, false, 'Ampliación de 8 puestos de red'),
  ( 3, 12, 'rejected', 40, null, false, 'Sustitución de luminarias de la sala de máquinas'),
  ( 4,  5, 'accepted', null, 42, false, 'Renovación de climatización de la biblioteca'),
  ( 5,  9, 'accepted', null, 47, false, 'Revisión anual de calderas, edificios A y B'),
  ( 6,  3, 'rejected', 25, null, false, 'Cambio de bombines en habitaciones'),
  ( 7, 14, 'sent', 18, null, false, null),
  ( 8,  8, 'rejected', 15, null, true, 'El cliente lo resolverá con su mantenedor'),
  ( 9,  2, 'sent', 10, null, false, 'Mantenimiento de splits de consultas'),
  (10, 16, 'sent', 6, null, false, null),
  (11, 24, 'sent', 3, null, false, 'Revisión de cuadros de la nave'),
  (12, 11, 'draft', 4, null, false, null),
  (13,  7, 'draft', 2, null, false, 'Pendiente de confirmar número de luminarias'),
  (14, 19, 'draft', 1, null, false, null),
  (15, 25, 'draft', 0, null, false, 'Borrador sin líneas');

alter table seed_quotes add column id uuid, add column wo_id uuid,
  add column c_at timestamptz, add column s_at timestamptz, add column d_at timestamptz;

update seed_quotes q set
  id    = ('00000000-0000-4000-f000-' || lpad(q.n::text, 12, '0'))::uuid,
  wo_id = case when q.order_n is null then null
               else ('00000000-0000-4000-d000-' || lpad(q.order_n::text, 12, '0'))::uuid end;

-- Aceptados: enviado 3 días antes del alta de la orden, aceptado 1 hora antes.
update seed_quotes q set
  d_at = wo.created_at - interval '1 hour',
  s_at = wo.created_at - interval '3 days',
  c_at = wo.created_at - interval '4 days'
from public.work_orders wo
where wo.id = q.wo_id;

update seed_quotes q set
  c_at = date_trunc('minute', now()) - q.age * interval '1 day' - interval '2 hours',
  s_at = case when q.status in ('sent', 'rejected') and not q.from_draft
              then date_trunc('minute', now()) - q.age * interval '1 day' + interval '1 day' end,
  d_at = case when q.status = 'rejected'
              then date_trunc('minute', now()) - q.age * interval '1 day' + interval '5 days' end
where q.order_n is null;

-- Los recientes no pueden quedar en el futuro. least() ignora NULL: sin el case, los borradores
-- (y los enviados, en d_at) recibirían fechas de envío o decisión que no tienen.
update seed_quotes set
  s_at = case when s_at is not null then least(s_at, now() - interval '1 hour') end,
  d_at = case when d_at is not null then least(d_at, now()) end;

insert into public.quotes
  (id, client_id, status, notes, work_order_id, created_by, sent_at, decided_at, created_at, updated_at)
select
  q.id, ('00000000-0000-4000-c000-' || lpad(q.client::text, 12, '0'))::uuid, q.status, q.notes,
  q.wo_id, '00000000-0000-4000-a000-000000000001', q.s_at, q.d_at, q.c_at,
  coalesce(q.d_at, q.s_at, q.c_at)
from seed_quotes q
order by q.c_at;

-- Líneas: los aceptados copian las de su orden; el resto, según su cliente.
insert into public.quote_lines
  (quote_id, service_id, description, quantity, unit_price_cents, vat_rate, position, created_at)
select q.id, wl.service_id, wl.description, wl.quantity, wl.unit_price_cents, wl.vat_rate,
       wl.position, q.c_at
from seed_quotes q
join public.work_order_lines wl on wl.work_order_id = q.wo_id;

create temp table seed_q_lines (q int, s int, qty numeric, pos int);
insert into seed_q_lines values
  ( 3, 10, 12, 1), ( 3, 2, 4, 2),
  ( 6, 11, 20, 1), ( 6, 2, 6, 2),
  ( 7, 7, 1, 1), ( 7, 2, 2, 2),
  ( 8, 6, 1, 1),
  ( 9, 4, 6, 1), ( 9, 1, 1, 2),
  (10, 8, 2, 1), (10, 2, 4, 2),
  (11, 8, 3, 1), (11, 2, 6, 2), (11, 3, 6, 3),
  (12, 1, 1, 1), (12, 5, 1.5, 2),
  (13, 10, 10, 1),
  (14, 6, 1, 1), (14, 2, 2, 2);

insert into public.quote_lines
  (quote_id, service_id, description, quantity, unit_price_cents, vat_rate, position, created_at)
select q.id, sv.id, sv.name, l.qty, sv.unit_price_cents, sv.vat_rate, l.pos, q.c_at
from seed_q_lines l
join seed_quotes q on q.n = l.q
join public.services sv on sv.id = ('00000000-0000-4000-e000-' || lpad(l.s::text, 12, '0'))::uuid;

-- Registro de actividad de los presupuestos (alta, envío y decisión), con los mismos details que
-- las RPC: save_quote {code, client_id, lines}, reject_quote {code, from_status},
-- accept_quote {code, work_order_id, work_order_code}.
insert into public.activity_logs (actor_id, action, entity_type, entity_id, details, created_at)
select '00000000-0000-4000-a000-000000000001', e.action, 'quote', qt.id, e.details, e.at
from seed_quotes q
join public.quotes qt on qt.id = q.id
left join public.work_orders wo on wo.id = q.wo_id
cross join lateral (select count(*)::int as n from public.quote_lines ql where ql.quote_id = qt.id) lc
cross join lateral (values
  ('create', jsonb_build_object('code', qt.code, 'client_id', qt.client_id, 'lines', lc.n), q.c_at),
  ('send',   jsonb_build_object('code', qt.code), q.s_at),
  ('accept', jsonb_build_object('code', qt.code, 'work_order_id', q.wo_id, 'work_order_code', wo.code), q.d_at),
  ('reject', jsonb_build_object('code', qt.code, 'from_status', case when q.s_at is null then 'draft' else 'sent' end), q.d_at)
) as e(action, details, at)
where (e.action = 'create')
   or (e.action = 'send' and q.s_at is not null)
   or (e.action = 'accept' and q.status = 'accepted')
   or (e.action = 'reject' and q.status = 'rejected');

set session_replication_role = origin;

drop table seed_wo_lines;
drop table seed_q_lines;
drop table seed_quotes;

drop table seed_orders;
drop function pg_temp.wd(int);
drop function pg_temp.done_day();
drop function pg_temp.done_started(timestamptz);
