# Despliegue en producción (Vercel + Supabase)

Guía para publicar FlowFix con los planes gratuitos. La ejecuta Alicia; ningún agente crea cuentas, proyectos ni claves. Issue #80.

**Reglas que no se saltan**
- Ningún secreto en el repositorio. Las claves solo en Vercel y en los secretos de GitHub.
- `SUPABASE_SERVICE_ROLE_KEY` nunca lleva el prefijo `NEXT_PUBLIC_` (se incrustaría en el navegador).
- El seed de desarrollo **no** se aplica tal cual en producción: sus usuarios usan la contraseña conocida `flow-dev-123`.
- Antes de publicar: `gitleaks` sin hallazgos en todo el historial (15-dic-2026: 203 commits, 0 hallazgos).

## 1. Proyecto de Supabase en la nube

1. Crear el proyecto en supabase.com (plan Free, región UE, p. ej. `eu-west`). Guardar la contraseña de la base de datos en un gestor de contraseñas.
2. Vincular y aplicar las migraciones (crean tablas, RLS, funciones, triggers y el bucket privado `work-order-photos`):
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref-del-proyecto>
   npx supabase db push --remote --dry-run
   npx supabase db push --remote
   npx supabase migration list --remote
   ```
   - El `ref` es el código de la URL del panel (`/project/<ref>`), sin `< >`. En PowerShell los signos `<` `>` dan error.
   - El CLI 3.x trabaja **en local por defecto**: sin `--remote`, `db push` se aplica al Docker y no a la nube.
   - `--dry-run` lista lo que se aplicaría sin tocar nada; la última orden debe mostrar todas las migraciones en la columna *Remote*.
   - `db push` **no** aplica `seed.sql`. No usar `--include-seed`.
3. Comprobar en *Table Editor* que todas las tablas de `public` muestran RLS activado y en *Storage* que `work-order-photos` es **privado**.

## 2. Autenticación (panel de Supabase)

`supabase/config.jsonc` solo afecta al entorno local; en la nube se configura en el panel.

| Ajuste | Dónde | Valor |
|---|---|---|
| Registro público | Authentication › Sign In / Providers › *Allow new users to sign up* | **Desactivado** |
| Inicio anónimo | mismo sitio | Desactivado |
| Confirmación de email | Email provider | Indiferente: las altas las hace el admin ya confirmadas |
| Contraseña mínima | Authentication › Policies/Password | **≥ 10** caracteres, con letras y números |
| Site URL | Authentication › URL Configuration | `https://<proyecto>.vercel.app` |
| Redirect URLs | mismo sitio | solo `https://<proyecto>.vercel.app/**` |
| MFA (TOTP) | Authentication › Multi-Factor › *Authenticator app* | **Activado** (alta y verificación) |

Prueba: con la clave anon, `supabase.auth.signUp(...)` debe devolver error («Signups not allowed»).

**MFA (RN-14):** todo admin que no sea de demo activa el doble factor en su primer login (escanea el QR con una app de autenticación: Bitwarden Authenticator, Google Authenticator, Aegis…). **Si se pierde el dispositivo:** Authentication › Users › el usuario › *Factors* › borrar el factor; en el siguiente login vuelve a pedir activarlo. Haz esto solo desde el panel, nunca desde la app.

## 3. Usuarios y datos de producción

**Cuenta de Alicia (admin principal):** crearla en *Authentication › Users › Add user* con una contraseña larga y única, marcada como confirmada. Después, en *SQL Editor*, crear su perfil de admin y marcarlo como **principal** (RN-12: ningún otro admin podrá bloquearlo):
```sql
insert into public.profiles (id, full_name, role, is_owner)
select id, '<nombre>', 'admin', true from auth.users where email = '<email>';
-- si el perfil ya existe:
update public.profiles set is_owner = true
where id = (select id from auth.users where email = '<email>');
```

**Admin de demo para el profesorado** (decisión 15-dic): cuenta **distinta** de la principal, para que si la bloquean o cambian datos la cuenta de Alicia siga a salvo. Contraseña propia, que solo se entrega en el formulario de la entrega.

**Datos de demo** (inventados, sin datos personales reales). Dos opciones:
- **A. Crearlos a mano** desde la app con el admin de demo. Lo más seguro.
- **B. Cargar `seed.sql`** en *SQL Editor* y, **en la misma sesión**, sustituir todas las contraseñas del seed:
  ```sql
  update auth.users
  set encrypted_password = extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf'))
  where email like '%@flow.local' or email like '%@example.com';
  ```
  Después, dar al admin de demo su contraseña propia desde el panel. Comprobar antes de entregar que `flow-dev-123` **no** entra con ningún usuario. Ojo: el seed desactiva triggers con `session_replication_role`; si el panel no lo permite, usar la opción A.

**Restaurar la demo** si el profesorado la estropea: repetir la opción elegida (las bajas son lógicas; no se borra nada).

## 4. Vercel

1. *Add New › Project* e importar `aliciaperez01/FLOWFIX` (Vercel detecta Next.js; sin `vercel.json`).
2. *Settings › Environment Variables*, solo en **Production**:

   | Variable | Valor | Pública |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL de Supabase | sí |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | clave `anon` / publishable | sí |
   | `SUPABASE_SERVICE_ROLE_KEY` | clave `service_role` / secret | **no** |

3. Desplegar y comprobar la URL de **producción** en una ventana de incógnito.
4. *Settings › Deployment Protection*: desactivar *Vercel Authentication* (requisito de la entrega). Las vistas previas (*preview*) quedan también públicas: no usarlas con datos ni para pruebas.
5. Límite de cuerpo de las funciones de Vercel: 4,5 MB. Las fotos ya están limitadas a 4 MB (#78).

## 5. Repositorio

Privado, con acceso para el profesorado (decisión 15-dic): *Settings › Collaborators › Add people*, rol **Read**. Comprobar que `claude/`, `.claude/settings.local.json` y los `.env*` reales no están versionados.

## 6. Pausa del plan gratuito

Supabase Free pausa el proyecto tras unos 7 días sin actividad. Mientras está pausado la web carga pero no deja iniciar sesión.

- **Aviso automático:** `.github/workflows/supabase-keepalive.yml` hace cada 3 días una consulta mínima con la clave anon (no lee datos: anon no tiene permisos). Requiere dos secretos del repositorio en *Settings › Secrets and variables › Actions*: `SUPABASE_URL` y `SUPABASE_ANON_KEY`. Probarlo con *Actions › Supabase keep-alive › Run workflow*. GitHub desactiva las tareas programadas de repos sin actividad durante 60 días.
- **Si aun así se pausa:** panel de Supabase › *Restore project*. Tarda unos minutos y conserva los datos.

## 7. Comprobación final antes de entregar

- [ ] URL de producción abre en incógnito sin login de Vercel.
- [ ] Login con el admin de demo funciona; `flow-dev-123` no entra con ningún usuario.
- [ ] Registro público rechazado (`signUp` con la clave anon da error).
- [ ] Subida de una foto desde el móvil funciona y se ve en el detalle de la orden.
- [ ] `SUPABASE_SERVICE_ROLE_KEY` no aparece en el código del navegador (DevTools › Sources, buscar `service_role`).
- [ ] La Action de keep-alive ha corrido en verde al menos una vez.
- [ ] Profesorado con acceso de lectura al repo.

## 8. Mantenimiento: fotos huérfanas

Archivos del bucket `work-order-photos` sin fila en la BD (subida interrumpida o borrado fallido). No se ven en la app, pero ocupan espacio. Con `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` del entorno que se quiere revisar en las variables de la terminal:

```bash
node scripts/clean-photo-orphans.mjs           # solo lista (más de 1 h de antigüedad)
node scripts/clean-photo-orphans.mjs --delete  # borra los listados
```

Revisar la lista antes de borrar. Nunca automatizarlo.

Después de publicar: auditoría de seguridad completa (cabeceras, CSP, ZAP contra la URL pública) como epic aparte.
