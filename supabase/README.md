# Supabase local de FLOW

Requisitos: Docker Desktop en marcha (`docker` en el PATH).

```bash
npx supabase start        # levanta la pila local
npx supabase db reset     # aplica migraciones + seed.sql
npx supabase status       # URLs y claves locales (no copiarlas al repo)
npx supabase gen types typescript --local > src/types/supabase.ts
npx supabase stop
```

Las variables que necesita la app están en `.env.example` (solo nombres). Los valores
locales salen de `npx supabase status` y van en `.env.local`, que no se versiona.

`npm run setup:env` lo genera automáticamente. En Windows añade al PATH las rutas de
Docker Desktop (`%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin` y
`%ProgramFiles%\Docker\Docker\resources\bin`) aunque Git Bash no las tenga. Si falla,
indica la causa: Docker no encontrado (instalarlo), Docker no responde (abrir Docker
Desktop) o Supabase parado (`npx supabase start`).

## Migraciones

| Archivo | Contenido |
|---|---|
| `*_init_schema.sql` | Enums, 6 tablas, CHECK, FK `ON DELETE RESTRICT`, índices |
| `*_business_rules.sql` | Funciones de rol, triggers de RN-01…RN-04, transiciones SPEC §4, `updated_at` |
| `*_rls_policies.sql` | RLS y privilegios (RN-05, RN-06) |

Una migración nueva por cambio; nunca editar una ya aplicada.

Los errores de reglas usan SQLSTATE `23514` (regla de negocio) o `42501` (permiso),
con el mensaje prefijado por `RN-xx` o `SPEC §4`.

## Usuarios de desarrollo (SOLO LOCAL)

Creados por `seed.sql`. Contraseña de todos: **`flow-dev-123`**. Nunca en producción.

Doble factor (RN-14, #101): `admin@flow.local` tiene un factor TOTP **ya verificado** con el
secreto de prueba **`JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP`** (base32, SHA-1, 6 dígitos, 30 s). Añádelo a mano
en tu app de autenticación para entrar en local; los tests generan el código con `node:crypto`.
Solo local: en producción cada admin activa su propio factor en `/mfa/setup`.

| Email | Rol | Nombre · especialidad | profile id | technician id |
|---|---|---|---|---|
| admin@flow.local | admin | Ana Admin | `00000000-0000-4000-a000-000000000001` | — |
| tecnico1@flow.local | technician | Tomás Técnico · Climatización | `…-a000-000000000002` | `…-b000-000000000001` |
| tecnico2@flow.local | technician | Teresa Técnica · Electricidad | `…-a000-000000000003` | `…-b000-000000000002` |
| tecnico3@flow.local | technician | Javier Moreno Díaz · Fontanería | `…-a000-000000000004` | `…-b000-000000000003` |
| tecnico4@flow.local | technician | Lucía Romero Vega · Ascensores | `…-a000-000000000005` | `…-b000-000000000004` |
| tecnico5@flow.local | technician | Manuel Jiménez Ortega · Calefacción | `…-a000-000000000006` | `…-b000-000000000005` |
| tecnico6@flow.local | technician | Carmen Navarro Ruiz · Telecomunicaciones | `…-a000-000000000007` | `…-b000-000000000006` |
| tecnico7@flow.local | technician | Rocío Delgado Prieto · Climatización | `…-a000-000000000008` | `…-b000-000000000007` |
| tecnico8@flow.local | technician | Antonio Gil Serrano · Electricidad | `…-a000-000000000009` | `…-b000-000000000008` |
| tecnico9@flow.local | technician | Pilar Castro Molina · Fontanería | `…-a000-000000000010` | `…-b000-000000000009` |
| tecnico10@flow.local | technician | Francisco Ramos León · Mantenimiento general | `…-a000-000000000011` | `…-b000-000000000010` |
| tecnico11@flow.local | technician | Elena Ortiz Campos · Calefacción | `…-a000-000000000012` | `…-b000-000000000011` |
| tecnico12@flow.local | technician | David Márquez Rubio · Telecomunicaciones | `…-a000-000000000013` | `…-b000-000000000012` |

Turnos (#63): técnicos 1–6 mañana lunes–viernes; 7–10 tarde y 11–12 mañana con descansos rotados (cubren los 7 días en mañana y tarde). Excepciones de ejemplo en los técnicos 11 y 12.

Datos de ejemplo inventados (empresas de Sevilla y alrededores; CIF con formato válido y
numeración ficticia, teléfonos 954 000 xxx, emails `@example.com`):

- **25 clientes** (`…-c000-0000000000{01..25}`). Los 3 primeros son los originales que usan los tests.
- **60 órdenes** (`…-d000-0000000000{01..60}`), con fechas relativas a `now()` en días laborables
  (Europe/Madrid): semana anterior, actual, siguiente y resto del mes. Todas las prioridades y
  estados; urgentes, sin asignar, 4 de varios días, 3 sin fecha y 2 asignadas vencidas. Carga
  desigual entre técnicos (16/12/10/5/4/3) para dejar huecos en la planificación.
- Las órdenes 1–5 son las originales (ids estables para los tests).

Las marcas `started_at`/`completed_at` las fija normalmente el trigger
`work_orders_a_stamp_status_times` (= `now()`). El seed lo desactiva **solo mientras siembra**
para tener completadas en días pasados y lo vuelve a activar; las transiciones se hacen con la
sesión simulada de cada técnico, así que el resto de triggers (RN-01…RN-05, historial) se aplica.
Las filas de `work_order_history` quedan con la fecha del seed (las pone la BD).
