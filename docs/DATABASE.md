# FlowFix — Modelo de datos

Versión 0.1 · Fase 0. **Diseño previsto**: aún no existen tablas reales. PostgreSQL (Supabase). Las reglas RN-xx están en `SPEC.md` §5.

## 1. Diagrama de relaciones

```
auth.users 1──1 profiles 1──0..1 technicians
                   │                   │
                   │ created_by        │ technician_id (nullable)
                   ▼                   ▼
clients 1──────────* work_orders *─────┘
                       │
                       1
                       │
                       * work_order_history

profiles 1──* activity_logs (actor_id)

clients 1──* quotes 1──* quote_lines *──1 services
               │ work_order_id (0..1)            1
               ▼                                 │
           work_orders 1──* work_order_lines *───┘

technicians 1──* technician_shifts      (semana tipo, #turnos)
technicians 1──* shift_exceptions       (excepciones por fecha)
profiles    1──* notifications *──1 work_orders
work_orders 1──* work_order_photos (máx. 3) ──→ storage.objects (bucket privado)
```

## 2. Tipos enumerados

- `user_role`: `admin`, `technician`
- `work_order_status`: `pending`, `assigned`, `in_progress`, `completed`, `cancelled`
- `work_order_priority`: `low`, `medium`, `high`, `urgent`
- `work_order_type` (#53): `plumbing` Fontanería, `electrical` Electricidad, `hvac` Climatización, `telecom` Telecomunicaciones, `locksmith` Cerrajería, `maintenance` Mantenimiento general, `other` Otros
- `shift_kind` (turnos): `morning` Mañana 07:00–15:00, `afternoon` Tarde 14:00–22:00 (Europe/Madrid; horas en la función `shift_window`, misma constante en `src/lib/shifts`)
- `shift_exception_kind` (turnos): `off` Libre (vacaciones, baja, permiso), `extra` Turno extra
- `notification_kind` (avisos): `work_order_assigned`
- `quote_status` (#49): `draft` Borrador, `sent` Enviado, `accepted` Aceptado, `rejected` Rechazado

## 3. Tablas

Convención: `id uuid` PK (`gen_random_uuid()`), `created_at`/`updated_at timestamptz` (UTC). Todas las FK con `ON DELETE RESTRICT` salvo donde se indique (RN-06).

### profiles
Perfil de cada usuario autenticado.

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK, FK → `auth.users.id` |
| full_name | text | NOT NULL |
| role | user_role | NOT NULL |
| is_active | boolean | NOT NULL, default true |
| is_owner | boolean | NOT NULL, default false. Admin principal (RN-12, #84): índice único parcial `WHERE is_owner` (como máximo uno); solo puede ser `true` con `role = admin` |
| is_demo | boolean | NOT NULL, default false. Usuario de demo del profesorado (RN-14, #101/#102): exento de MFA. Solo `service_role` puede ponerlo o quitarlo (trigger `profiles_protect_demo`, como el del principal); incompatible con `is_owner` (CHECK) |
| created_at, updated_at | timestamptz | NOT NULL |

Protección del principal (RN-12): trigger `profiles_protect_owner` (`BEFORE INSERT OR UPDATE`, `SECURITY INVOKER` para poder ver el rol real de quien escribe: `current_user` y el `role` de PostgREST) que, para los roles de la app (`authenticated`, `anon`), impide crear un perfil con `is_owner` o cambiar `is_owner` y, si la fila es la del principal, desactivarla o cambiarle el rol. `set_user_active` y `revoke_user_sessions` también lo rechazan (error `42501`). La marca solo se asigna como `postgres` (SQL Editor o migración).

MFA en BD (RN-14, #101): `current_user_role()` devuelve `null` a un admin con `is_demo = false` cuya sesión no sea `aal2` (claim `aal` de `auth.jwt()`). Así RLS, `is_admin()` y las RPC de admin exigen el segundo factor aunque alguien salte la interfaz. Técnicos y admins de demo no cambian.

### clients

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| name | text | NOT NULL |
| tax_id | text | UNIQUE, nullable (CIF/NIF) |
| contact_name | text | nullable |
| email | text | nullable |
| phone | text | nullable |
| address | text | nullable |
| is_active | boolean | NOT NULL, default true |
| created_at, updated_at | timestamptz | NOT NULL |

### technicians
Datos operativos del técnico. Separado de `profiles` para no mezclar identidad y datos de trabajo.

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| profile_id | uuid | NOT NULL, UNIQUE, FK → profiles.id; el perfil debe tener `role = 'technician'` |
| phone | text | nullable |
| specialty | text | nullable |
| is_active | boolean | NOT NULL, default true |
| created_at, updated_at | timestamptz | NOT NULL |

### work_orders

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| code | text | NOT NULL, UNIQUE (referencia legible) |
| client_id | uuid | NOT NULL, FK → clients.id |
| technician_id | uuid | nullable, FK → technicians.id |
| title | text | NOT NULL |
| description | text | nullable |
| priority | work_order_priority | NOT NULL, default `medium` |
| type | work_order_type | NOT NULL, sin default (#53). La migración rellena las existentes con `other` y luego quita el default; el seed asigna tipos coherentes con el título |
| status | work_order_status | NOT NULL, default `pending` |
| scheduled_start | timestamptz | nullable |
| scheduled_end | timestamptz | nullable |
| started_at | timestamptz | nullable |
| completed_at | timestamptz | nullable. Ambas las fija el trigger `work_orders_a_stamp_status_times` al cambiar de estado; solo si escribe `service_role` y la sentencia trae el valor, se respeta (carga de datos de demo, #102). Ni la app ni ningún rol de usuario pueden fijarlas |
| resolution_notes | text | nullable |
| created_by | uuid | NOT NULL, FK → profiles.id |
| created_at, updated_at | timestamptz | NOT NULL |

CHECK previstos:
- `scheduled_end IS NULL OR scheduled_start IS NULL OR scheduled_end > scheduled_start` (RN-03)
- `completed_at IS NULL OR (started_at IS NOT NULL AND completed_at >= started_at)` (RN-03)
- `status <> 'completed' OR (technician_id IS NOT NULL AND started_at IS NOT NULL AND completed_at IS NOT NULL AND length(trim(resolution_notes)) > 0)` (RN-02)
- `status IN ('pending','cancelled') OR technician_id IS NOT NULL`

### work_order_history
Registro de cambios de estado y asignación. Solo inserción.

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| work_order_id | uuid | NOT NULL, FK → work_orders.id |
| from_status | work_order_status | nullable (null en la creación) |
| to_status | work_order_status | NOT NULL |
| from_technician_id | uuid | nullable, FK → technicians.id |
| to_technician_id | uuid | nullable, FK → technicians.id |
| changed_by | uuid | NOT NULL, FK → profiles.id |
| note | text | nullable |
| created_at | timestamptz | NOT NULL |

### activity_logs
Auditoría general. Solo inserción.

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| actor_id | uuid | NOT NULL, FK → profiles.id |
| action | text | NOT NULL (`create`, `update`, `deactivate`, `activate`, `assign`, `status_change`, `cancel`); `activate` = reactivar (Issue de actividad) |
| entity_type | text | NOT NULL (`client`, `technician`, `work_order`, `profile`) |
| entity_id | uuid | NOT NULL |
| details | jsonb | nullable (campos cambiados; nunca secretos) |
| created_at | timestamptz | NOT NULL |

Desde #49: `entity_type` admite también `service` y `quote`, y `action` admite `send`, `accept` y `reject`.

### services (#49)
Catálogo. Importes en **céntimos enteros** (sin errores de redondeo).

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| name | text | NOT NULL, CHECK `length(trim(name)) > 0` |
| description | text | nullable |
| unit_price_cents | integer | NOT NULL, CHECK ≥ 0 |
| vat_rate | numeric(5,2) | NOT NULL, default 21, CHECK entre 0 y 100 |
| is_active | boolean | NOT NULL, default true |
| created_at, updated_at | timestamptz | NOT NULL |

### quotes (#49)

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| code | text | NOT NULL, UNIQUE (`PRE-0001`, secuencia propia) |
| client_id | uuid | NOT NULL, FK → clients.id |
| status | quote_status | NOT NULL, default `draft` |
| notes | text | nullable |
| work_order_id | uuid | nullable, UNIQUE, FK → work_orders.id |
| created_by | uuid | NOT NULL, FK → profiles.id |
| sent_at, decided_at | timestamptz | nullable |
| created_at, updated_at | timestamptz | NOT NULL |

CHECK: `status = 'accepted'` ⇔ `work_order_id IS NOT NULL`; `decided_at IS NOT NULL` si `status IN ('accepted','rejected')`.

### quote_lines y work_order_lines (#49)
Misma estructura; la FK al padre es `quote_id` (→ quotes.id, `ON DELETE CASCADE`: las líneas de un borrador se reemplazan) o `work_order_id` (→ work_orders.id, `ON DELETE CASCADE`). Copia congelada del servicio (RN-08).

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| quote_id / work_order_id | uuid | NOT NULL, FK al padre |
| service_id | uuid | NOT NULL, FK → services.id |
| description | text | NOT NULL (nombre del servicio al añadir la línea) |
| quantity | numeric(10,2) | NOT NULL, CHECK > 0 |
| unit_price_cents | integer | NOT NULL, CHECK ≥ 0 |
| vat_rate | numeric(5,2) | NOT NULL, CHECK entre 0 y 100 |
| position | smallint | NOT NULL (orden de las líneas) |
| created_at | timestamptz | NOT NULL |

Cálculo (una sola fórmula, en BD y en `src/lib/billing`): base de línea = `round(quantity × unit_price_cents)`; IVA de línea = `round(base × vat_rate / 100)`; totales = suma de líneas. El importe no es columna de `work_orders`: el técnico puede leer su fila y vería el precio (RN-07).

### technician_shifts (turnos, F-TEC-3)
Semana tipo: como máximo un turno por día de la semana.

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| technician_id | uuid | NOT NULL, FK → technicians.id |
| weekday | smallint | NOT NULL, CHECK 1–7 (ISO: 1 = lunes) |
| shift | shift_kind | NOT NULL |
| created_at, updated_at | timestamptz | NOT NULL |

UNIQUE (technician_id, weekday). Trigger: como máximo **5 días** con turno por técnico (RN-09, 2 libres).

### shift_exceptions (turnos, F-TEC-4)

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| technician_id | uuid | NOT NULL, FK → technicians.id |
| date | date | NOT NULL (día en Europe/Madrid) |
| kind | shift_exception_kind | NOT NULL |
| shift | shift_kind | NULL; NOT NULL si `kind = 'extra'`, NULL si `off` (CHECK) |
| reason | text | NULL (motivo de la ausencia) |
| created_by | uuid | NOT NULL, FK → profiles.id |
| created_at | timestamptz | NOT NULL |

UNIQUE (technician_id, date). Un `extra` solo en un día sin turno en la semana tipo y sin dejar al técnico con menos de 2 días libres esa semana (trigger). Una excepción `off` en un día con órdenes asignadas se rechaza (hay que reasignarlas antes). Se borran físicamente (no son históricas; el cambio queda en `activity_logs`).

### notifications (avisos, F-NOT-1)

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| recipient_id | uuid | NOT NULL, FK → profiles.id |
| kind | notification_kind | NOT NULL |
| work_order_id | uuid | NOT NULL, FK → work_orders.id |
| created_at | timestamptz | NOT NULL |
| read_at | timestamptz | NULL |

Índice `(recipient_id, created_at desc) where read_at is null`. Sin datos de precios (RN-07).

### work_order_photos (fotos, F-OT-8)

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK (también nombre del objeto) |
| work_order_id | uuid | NOT NULL, FK → work_orders.id |
| technician_id | uuid | NOT NULL, FK → technicians.id (quien la sube) |
| storage_path | text | NOT NULL UNIQUE (`<work_order_id>/<id>.webp`, generado en servidor) |
| width, height | integer | NOT NULL, CHECK > 0 |
| size_bytes | integer | NOT NULL, CHECK entre 1 y 2 097 152 (WebP guardado ≤ 2 MB, como el bucket; #87) |
| created_at | timestamptz | NOT NULL |

Trigger BEFORE INSERT/DELETE: la orden debe estar `in_progress` y asignada a quien escribe; máximo **3** filas por orden (con bloqueo de la orden `FOR UPDATE` para evitar carreras). Con la orden `completed` o `cancelled` no se insertan ni borran. Al insertar, el objeto `storage_path` debe existir ya en el bucket `work-order-photos` (`storage.objects`): no hay filas sin archivo (#87).

**Almacenamiento**: bucket `work-order-photos` **privado** (`public = false`), `allowed_mime_types = {image/webp}`, `file_size_limit = 2 MB` (tras recodificar). Sin políticas de `storage.objects` para `anon`/`authenticated`: solo el servidor sube y firma con `service_role` (`src/lib/supabase/admin.ts`, server-only) tras comprobar rol y propiedad. URL firmada de 5 min.

### rate_limits (límite de peticiones, RN-13, #99)

| Columna | Tipo | Restricciones |
|---|---|---|
| key | text | PK (`login:email-ip:<hash>`, `login:ip:<hash>`, `login:email:<hash>`, `photo:<user_id>`, `user-create:<user_id>`; email e IP con hash SHA-256, nunca en claro) |
| count | integer | NOT NULL, CHECK ≥ 0 |
| window_start | timestamptz | NOT NULL |
| expires_at | timestamptz | NOT NULL |

Sin RLS útil para la app: RLS activada **sin políticas** y sin grants para `anon` ni `authenticated`. Función `check_rate_limit(p_key text, p_limit int, p_window_seconds int, p_consume boolean)` SECURITY DEFINER, `search_path=''`, `EXECUTE` solo para `service_role`: en una sola sentencia (`INSERT … ON CONFLICT … DO UPDATE`) reinicia la ventana si ha caducado, suma 1 si `p_consume` y devuelve si se ha superado el límite y los segundos que faltan. Purga filas caducadas de forma oportunista. `release_rate_limit(p_key text)` (mismas garantías: SECURITY DEFINER, `search_path=''`, solo `service_role`) resta 1 al contador de la ventana vigente, sin bajar de 0 ni tocar ventanas caducadas: devuelve la reserva de un login correcto (ARCHITECTURE §5.2). Se llama solo desde el servidor (`src/lib/security/rate-limit.ts`, server-only, con `service_role`).

### Recargo de fin de semana (RN-10)
Sin columna nueva: `weekend_surcharge_rate()` (función inmutable, devuelve 25) y `is_weekend_order(scheduled_start)` (sábado/domingo en Europe/Madrid). Recargo de la orden = `round(base × 25 / 100)` y su IVA = `round(iva × 25 / 100)`, calculados en la misma fórmula de BD y de `src/lib/billing`. `earnings_series` lo incluye. Como las órdenes `completed` no cambian de fecha, el recargo queda congelado al completarse (RN-08).
Detalles (#66): `is_weekend_order` es STABLE (depende de la zona horaria); la fórmula vive en la auxiliar `weekend_surcharge_cents(importe, scheduled_start)` (0 si no es fin de semana), y en código en `src/lib/billing/money.ts` (`WEEKEND_SURCHARGE_RATE`, `orderAmounts`). En «Servicios e importe» el recargo es una línea calculada sobre los totales de la orden (base en Base; su IVA en el texto secundario y en el total). Migración `20261214200000_weekend_surcharge.sql`.

## 4. Lógica en base de datos (prevista)

- **Trigger de historial** en `work_orders` (AFTER INSERT/UPDATE de `status` o `technician_id`) → inserta en `work_order_history` (RN-04). Así no depende de que la aplicación lo recuerde.
- **Actividad del técnico** (AFTER UPDATE de `status` en `work_orders`, `SECURITY DEFINER`, `search_path = ''`): si quien cambia el estado es un técnico (`current_user_role() = 'technician'`), inserta en `activity_logs` `status_change` con `details = {from, to}` en la misma transacción. Las RPC del admin ya registran sus propios cambios, así que el trigger no duplica. El técnico sigue sin permiso de inserción directa en `activity_logs`.
- **Clientes** pasan a RPC (`create_client`, `update_client`, `set_client_active`) con el registro dentro de la transacción, como técnicos, usuarios y órdenes (decisión del 2-dic, se aplica al tocar clientes).
- **Validación de transiciones** (BEFORE UPDATE): rechaza transiciones no listadas en `SPEC.md` §4 y cambios sobre órdenes `completed`/`cancelled`.
- **Validación de asignación** (BEFORE INSERT/UPDATE): `technician_id` debe apuntar a un técnico con `is_active = true`; `client_id` a un cliente activo al crear (RN-01).
- **Fechas no futuras** (BEFORE INSERT/UPDATE): `started_at` y `completed_at` ≤ `now()` (RN-03; no va en CHECK porque `now()` no es inmutable).
- `work_orders_before_write` (#53): `type` se añade a las columnas que el técnico no puede modificar (RN-05). Las RPC `create_work_order`/`update_work_order` se recrearon con DROP + CREATE para que no quede la firma antigua sin `p_type`.
- `updated_at` mantenido por trigger.
- **Marcas de tiempo del técnico** (BEFORE UPDATE, Issue #23): al pasar a `in_progress` la BD fija `started_at = now()` y al pasar a `completed` fija `completed_at = now()`, ignorando lo que envíe la aplicación. En cualquier otro UPDATE se conservan los valores anteriores: nadie puede escribir `started_at` ni `completed_at` a mano. Así no dependen del reloj del servidor de la app ni se pueden manipular (RN-03).
- `work_order_history` y `activity_logs`: sin políticas UPDATE/DELETE (RN-06).
- **Integridad de presupuestos y líneas** (#56, `20261211200000_billing_integrity_triggers.sql`). Triggers BEFORE, `SECURITY INVOKER`, `search_path = ''`, sin EXECUTE para public/anon/authenticated y **sin excepción para el admin ni la `service_role`** (solo el propietario puede desactivarlos):
  - `quotes_before_write` (INSERT/UPDATE): nace en `draft` sin `sent_at`/`decided_at`/`work_order_id`; `code` y `created_by` inmutables; fuera de `draft` no cambian `client_id` ni `notes`; transiciones `draft→sent` (fija `sent_at`), `draft|sent→rejected` y `sent→accepted` (fijan `decided_at`; aceptar exige `work_order_id`); esas tres columnas solo cambian en su transición; `accepted`/`rejected` inmutables (fila completa salvo `updated_at`).
  - `quote_lines_before_write` (INSERT/UPDATE/DELETE): el presupuesto de origen y, si cambia `quote_id`, el de destino deben estar en `draft`.
  - `work_order_lines_before_write` (INSERT/UPDATE/DELETE): la orden de origen y la de destino no pueden estar `completed`/`cancelled`.
  - Concurrencia: los triggers de líneas bloquean las filas padre `FOR SHARE` en orden de id (sin deadlocks entre sí); un cambio de estado del padre espera a que termine la escritura de líneas. Las RPC bloquean el padre `FOR UPDATE` antes.
  - Si el padre no existe (cascada o FK inválida), el trigger no actúa y decide la FK.
  - Errores 23514: `QUOTE_TRANSITION` (alta fuera de `draft`, transición no válida, cambio de fechas/orden sin transición), `QUOTE_LOCKED` (inmutables, datos fuera de `draft`, líneas de presupuestos no `draft`), `ORDER_LINES_LOCKED`.
  - Seed: el bloque de #49 se carga con `session_replication_role = replica` (desactiva triggers y FK en ese bloque; solo el propietario).
  - `quotes_before_write` además exige ≥ 1 línea en `draft→sent` (`QUOTE_NO_LINES`) y, en `sent→accepted`, que la orden exista y sea del mismo `client_id` (`QUOTE_CLIENT_MISMATCH`).
  - Sin borrado ni vaciado (RN-06): `quotes_no_delete` y `work_orders_no_delete` (BEFORE DELETE por fila) y `*_no_truncate` en `quotes`, `quote_lines`, `work_order_lines` y `work_orders` (BEFORE TRUNCATE), con `prevent_physical_delete()` (INVOKER, `search_path = ''`; 42501 «RN-06: no se permite borrar ni vaciar <tabla>; usa la cancelación o la baja lógica»). El historial y la actividad siguen con `prevent_modification()` (RN-04). Las líneas sueltas sí se borran (borradores y `set_work_order_lines`); ya no hay borrado en cascada porque los padres no se borran.
  - Riesgos residuales: el propietario/superusuario puede desactivar triggers; dos escrituras directas que bloquean una línea y luego actualizan su padre en la misma transacción pueden provocar un deadlock (Postgres aborta una).
  - Pruebas: `npm run test:integration` (`tests/integration/billing-integrity.test.ts`, cliente admin directo y `service_role`). Migraciones: `npx supabase db reset` en local; en remoto, `supabase db push`.

### Funciones RPC (escrituras atómicas)
Cuando una acción escribe en varias tablas, va en una función para que sea **todo o nada** (una transacción). `SECURITY INVOKER` (la RLS sigue aplicando), comprueban `is_admin()` y si no lanzan SQLSTATE 42501; escriben su propio registro en `activity_logs`.

- `update_technician(p_id uuid, p_full_name text, p_phone text, p_specialty text)`: actualiza `technicians` (phone, specialty) y `profiles.full_name`, y registra `update`. Si falla cualquier paso no se guarda nada (Issue #17).
- `set_technician_active(p_id uuid, p_active boolean)`: cambia `technicians.is_active` y registra `deactivate` o `update` con `details.is_active = true`.
- `register_user_profile(p_user_id uuid, p_full_name text, p_role user_role, p_phone text, p_specialty text)`: tras crear el usuario en Auth, crea `profiles` y, si el rol es `technician`, `technicians`, y registra `create` (entity_type `profile`). Si falla, la Server Action borra el usuario recién creado en Auth (única excepción al borrado físico: un alta que no llegó a existir) (Issue #19).
- `set_user_active(p_user_id uuid, p_active boolean)`: cambia `profiles.is_active` (y `technicians.is_active` al bloquear) y registra `deactivate`/`update`. Rechaza que el admin se bloquee a sí mismo. El bloqueo en Supabase Auth (`ban_duration`) lo aplica la Server Action con la `service_role`.

- `list_users()`: devuelve `(id, full_name, email, role, is_active, created_at)` uniendo `profiles` con `auth.users` (el email solo vive en Auth; no se duplica). Única función `SECURITY DEFINER` (necesita leer `auth.users`): `set search_path = ''`, comprueba `is_admin()` al principio (42501 si no) y solo devuelve esas columnas. Ejecutable solo por `authenticated`.
- `list_my_work_order_history(p_work_order_id uuid)` (Issue #25): historial de una orden para el técnico asignado. `SECURITY DEFINER`, `set search_path = ''`; si quien llama no es el técnico asignado actualmente a la orden → 42501. Devuelve `(id, created_at, from_status, to_status, from_technician_name, to_technician_name, technician_changed boolean, changed_by_self boolean, note)`; `technician_changed` = `from_technician_id IS DISTINCT FROM to_technician_id` (no se exponen ids): solo el **nombre** de los técnicos (`profiles.full_name`), nunca otros datos de perfil ni el autor si no es él (la interfaz muestra «Administración»). Ejecutable solo por `authenticated`.
- `revoke_user_sessions(p_user_id uuid)`: borra sus filas de `auth.sessions` (y con ellas los refresh tokens), para que al desbloquear tenga que iniciar sesión de nuevo. `SECURITY DEFINER` (escribe en el esquema `auth`), `search_path = ''`, comprueba `is_admin()` (42501) y no permite revocarse a uno mismo. La llama `set_user_active` al bloquear, dentro de la misma transacción; no se ejecuta directamente desde la app.
- Órdenes de trabajo del admin (Issue #21), todas `SECURITY INVOKER`, `search_path = ''`, 42501 si no es admin, P0002 si la orden no existe, y registro en `activity_logs` (entity_type `work_order`) en la misma transacción. Las reglas de §4 (transiciones, RN-01, RN-03, historial) las siguen aplicando los triggers; las funciones no las duplican:
  - `create_work_order(p_client_id, p_title, p_description, p_priority, p_type, p_scheduled_start, p_scheduled_end, p_technician_id)` → devuelve `id` y `code`. Con técnico nace `assigned`; sin él, `pending`. `created_by = auth.uid()`. Log `create`.
  - `update_work_order(p_id, p_title, p_description, p_priority, p_type, p_scheduled_start, p_scheduled_end)`: solo datos (incluido `type`, #53), no estado ni técnico. Rechaza órdenes `completed`/`cancelled`. Log `update`.
  - `assign_work_order(p_id, p_technician_id)`: con técnico → `assigned` (asignar o reasignar); con `null` → `pending` (desasignar). Log `assign`. Rechaza con 23514 (`ASSIGN_NOOP`) una asignación sin cambio, para no dejar registros vacíos.
  - `cancel_work_order(p_id)`: → `cancelled`. Log `cancel`.
- Servicios y presupuestos (#49), todas `SECURITY INVOKER`, `search_path = ''`, 42501 si no es admin, P0002 si no existe, con registro en `activity_logs` en la misma transacción. Las líneas llegan como `jsonb` `[{service_id, quantity}]`; la función copia nombre, precio e IVA del servicio (que debe estar activo, si no 23514) y reemplaza todas las líneas:
  - `create_service(p_name, p_description, p_unit_price_cents, p_vat_rate)` → `id`. Log `create`.
  - `update_service(p_id, …mismos campos)`. Log `update`. No toca líneas existentes (RN-08).
  - `set_service_active(p_id, p_active)`. Log `deactivate`/`activate`.
  - `save_quote(p_id uuid null, p_client_id, p_notes, p_lines jsonb)` → `id` y `code`. Sin `p_id` crea (cliente activo, RN-01); con `p_id` solo si está en `draft` (si no 23514). Log `create`/`update`.
  - `send_quote(p_id)`: `draft → sent`, exige ≥ 1 línea, fija `sent_at`. Log `send`.
  - `reject_quote(p_id)`: `draft|sent → rejected`, fija `decided_at`. Log `reject`.
  - `accept_quote(p_id, p_title, p_description, p_priority, p_type, p_scheduled_start, p_scheduled_end)` → `work_order_id` y `code`. Solo desde `sent`. Llama a `create_work_order` (sin técnico, nace `pending`), copia las líneas a `work_order_lines` y enlaza el presupuesto. Todo o nada. Log `accept` (quote) además del `create` de la orden.
  - `set_work_order_lines(p_id, p_lines jsonb)`: reemplaza las líneas de una orden no `completed`/`cancelled`. Log `update` (work_order) con `details.lines`. Desde `20261212100000_work_order_lines_keep_prices.sql` (RN-08): cada elemento admite `id` opcional; si es una línea actual de esa orden con el mismo `service_id`, conserva su `description`, `unit_price_cents` y `vat_rate` (solo cambian cantidad y posición), aunque el servicio esté desactivado. Sin `id`, con `id` ajeno o con otro servicio, es una línea nueva con el precio actual del catálogo (servicio activo). Las líneas que no vienen se eliminan. Como `work_order_lines` no tiene política UPDATE, la función borra y reinserta las conservadas con su mismo `id` y `created_at` (misma transacción; los triggers de #56 actúan). Un `id` repetido se trata como línea nueva. `save_quote` no cambia: en borrador siempre se usa el precio actual.
  - `earnings_series(p_from timestamptz, p_to timestamptz, p_bucket text)` → `(bucket_start, earnings_cents, completed_count)`, agrupando las órdenes `completed` por `completed_at` en Europe/Madrid (`day`, `week` o `month`). Base sin IVA. Solo lectura.
  - Contratos (decididos al implementar): `create_service` → uuid; `update_service`/`set_service_active` → void; `send_quote`, `reject_quote`, `set_work_order_lines` → código. `save_quote` acepta `p_lines` nulo (sin líneas). Errores 23514 con prefijos para la interfaz: `QUOTE_NOT_DRAFT`, `QUOTE_TRANSITION`, `QUOTE_NO_LINES`, `SERVICE_INACTIVE`; cantidad ≤ 0 o JSON que no es array → 23514; servicio inexistente → P0002. Auxiliar `billing_lines_from_json(jsonb)` (INVOKER, comprueba admin).
  - `earnings_series` devuelve todos los tramos de `[p_from, p_to)`, también los vacíos con 0; `bucket_start` timestamptz (inicio del tramo en Madrid); contadores bigint; `p_bucket` inválido → 22023.
  - `details` en activity_logs: `save_quote` `{code, client_id, lines: n}`; `set_work_order_lines` `{lines: [{service_id, description, quantity}]}`; `accept_quote` `{code, work_order_id, work_order_code}`.
- Turnos (F-TEC-3/4, RN-09), `SECURITY INVOKER`, `search_path = ''`, 42501 si no es admin, con registro en `activity_logs` (entity_type `technician`):
  - `set_technician_week(p_technician_id, p_days jsonb)`: reemplaza la semana tipo (`[{weekday, shift}]`, ≤ 5 días). Rechaza con `SHIFT_OFF_HAS_ORDERS` si deja libre una fecha de hoy en adelante con órdenes `assigned`/`in_progress` del técnico no cubierta por un `extra` (decisión de Alicia). Log `update` con `details.shifts`.
  - `add_shift_exception(p_technician_id, p_date, p_kind, p_shift, p_reason)` → id / `remove_shift_exception(p_id)`. Log `update` con `details.shift_exception` `{op, date, kind, shift}`: **el motivo nunca va al registro** (puede ser un dato de salud). Las excepciones no se editan (UPDATE revocado, `SHIFT_EXCEPTION_LOCKED`).
  - `shift_window(p_shift) → (start_time, end_time)` (`end` es palabra reservada) y la auxiliar `shift_rest_days(p_technician_id, p_date)` (días libres de esa semana ISO) y `technician_shift_on(p_technician_id, p_date) → shift_kind` (semana tipo + excepción; NULL = libre).
  - `assignable_technicians(p_start timestamptz, p_end timestamptz)` → `(id, full_name, week_hours)` de técnicos activos cuyo turno cubre la franja y que no superarían RN-09. Es la fuente del selector de F-OT-2.
  - `check_assignment(p_technician_id, p_start, p_end, p_exclude_order uuid)`: lanza 23514 con `SHIFT_OUTSIDE` (fuera de turno), `SHIFT_WEEK_HOURS` (> 40 h) o `SHIFT_REST_DAYS` (< 2 días libres). La llaman `create_work_order`, `update_work_order` (si hay técnico) y `assign_work_order`, y un trigger BEFORE en `work_orders` para escrituras directas. Órdenes de varios días: cada día debe tener turno, el inicio dentro del turno del primer día y el fin dentro del turno del último; las horas que cuentan son la intersección con los turnos. Bloqueo `FOR UPDATE` de la fila del técnico para que dos asignaciones simultáneas no superen el límite.
  - Detalles (#64): una orden **sin fecha no se puede asignar** (`SHIFT_OUTSIDE`); sin fin, solo el inicio debe caer en turno y cuenta 1 h; las 40 h suman assigned, in_progress y completed; `SHIFT_REST_DAYS` se mira en cada semana que abarca. `assignable_technicians` acepta un tercer parámetro opcional `p_exclude_order` (no cuenta la orden que se edita o reasigna); `week_hours` = horas ya ocupadas esa semana. El trigger solo comprueba al cambiar técnico o franja, o al pasar de pending a assigned (iniciar, completar y cancelar no se bloquean). Migración `20261214100000_shift_assignment.sql`.
- Avisos (F-NOT-1): trigger AFTER INSERT/UPDATE de `technician_id` en `work_orders` (`SECURITY DEFINER`, `search_path = ''`) inserta en `notifications` para el perfil del técnico nuevo. `mark_notifications_read(p_ids uuid[] null)`: marca leídas las propias (todas si NULL). `unread_notifications_count()`.
- Detalles (#67): migración `20261215100000_notifications.sql`; `mark_notifications_read` es SECURITY DEFINER (solo las propias, 42501 sin sesión) y `unread_notifications_count` INVOKER; el trigger no avisa al desasignar ni si el técnico no cambia. Un aviso de una orden reasignada a otro técnico se muestra como «Orden asignada que ya no está a tu cargo», sin enlace. El contador se refresca con `router.refresh()` en cada cambio de ruta (el layout no se repinta en navegación cliente), cada 60 s con la pestaña visible y tras marcar avisos como leídos (decisión de Alicia 15-dic). Abrir un aviso es un form con Server Action (funciona sin JS).
- Fotos (F-OT-8): las inserta y borra el servidor con la sesión del técnico (RLS) tras subir el objeto; si falla la fila, se borra el objeto (y viceversa).
- Desbloquear un usuario no reactiva su ficha de técnico: se reactiva aparte desde `/technicians`. Los registros usan `entity_type = 'profile'`.

## 5. Seguridad (RLS)

RLS activado en todas las tablas. Funciones auxiliares `current_user_role()`, `is_admin()` y `current_technician_id()` basadas en `profiles` y `auth.uid()` (`current_role` es palabra reservada de SQL).

| Tabla | admin | technician |
|---|---|---|
| profiles | lectura/escritura | leer el propio |
| clients | lectura/escritura | leer los clientes de sus órdenes |
| technicians | lectura/escritura | leer el propio |
| work_orders | lectura/escritura | leer y actualizar las asignadas a él (solo `status`, `started_at`, `completed_at`, `resolution_notes`) |
| work_order_history | lectura | leer el de sus órdenes; inserción solo vía trigger |
| activity_logs | lectura | sin acceso |
| technician_shifts, shift_exceptions | lectura/escritura (vía RPC) | leer los propios |
| notifications | sin acceso a las ajenas | leer las propias; UPDATE solo `read_at` vía RPC; INSERT solo vía trigger |
| work_order_photos | lectura | leer, insertar y borrar las de sus órdenes asignadas (reglas en trigger) |
| storage `work-order-photos` | sin políticas: solo `service_role` en servidor | sin acceso directo |
| services, quotes, quote_lines, work_order_lines (#49) | lectura; INSERT/UPDATE (y DELETE solo en líneas) para que funcionen las RPC INVOKER; reglas garantizadas por triggers (#56) | sin acceso (RN-07) |

## 6. Índices previstos

`work_orders(status)`, `work_orders(technician_id, scheduled_start)`, `work_orders(client_id)`, `work_order_history(work_order_id, created_at)`, `activity_logs(entity_type, entity_id)`, `activity_logs(created_at)`. Desde #49: `quotes(status, created_at)`, `quotes(client_id)`, `quote_lines(quote_id, position)`, `work_order_lines(work_order_id, position)`, `work_orders(completed_at) WHERE status = 'completed'`.

## 7. Migraciones

En `supabase/migrations/` (CLI de Supabase), una migración por cambio, nunca editar una ya aplicada. Datos de ejemplo solo en `supabase/seed.sql`, nunca en producción.
