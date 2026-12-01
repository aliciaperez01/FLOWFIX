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

| Email | Rol | profile id | technician id |
|---|---|---|---|
| admin@flow.local | admin | `00000000-0000-4000-a000-000000000001` | — |
| tecnico1@flow.local | technician | `00000000-0000-4000-a000-000000000002` | `00000000-0000-4000-b000-000000000001` |
| tecnico2@flow.local | technician | `00000000-0000-4000-a000-000000000003` | `00000000-0000-4000-b000-000000000002` |

Datos de ejemplo: 3 clientes (`…-c000-00000000000{1,2,3}`) y 5 órdenes
(`…-d000-00000000000{1..5}`): 1 pending, 1 assigned, 1 in_progress (técnico 1),
1 completed (técnica 2) y 1 cancelled.
