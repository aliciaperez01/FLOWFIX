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
| Contraseña mínima | Authentication › Policies/Password | **≥ 10** caracteres con minúscula, mayúscula, número y símbolo («Lowercase, uppercase letters, digits and symbols»). La app y `config.jsonc` aplican la misma política (#109) |
| Site URL | Authentication › URL Configuration | `https://<proyecto>.vercel.app` |
| Redirect URLs | mismo sitio | solo `https://<proyecto>.vercel.app/**` |
| MFA (TOTP) | Authentication › Multi-Factor › *Authenticator app* | **Enabled** (no «Verify Enabled»: con esa opción no se pueden activar factores nuevos y `/mfa/setup` falla) |

Prueba: con la clave anon, `supabase.auth.signUp(...)` debe devolver error («Signups not allowed»).

**MFA (RN-14):** todo admin que no sea de demo activa el doble factor en su primer login (escanea el QR con una app que muestre los códigos de 6 dígitos: Bitwarden Authenticator, Google Authenticator, Aegis…). Ojo: el gestor de contraseñas gratuito de Bitwarden guarda la clave pero no muestra los códigos; hace falta la app Bitwarden Authenticator, que es aparte. **Si se pierde el dispositivo:** Authentication › Users › el usuario › *Factors* › borrar el factor; en el siguiente login vuelve a pedir activarlo. Haz esto solo desde el panel, nunca desde la app.

## 3. Usuarios y datos de producción

**Cuenta de Alicia (admin principal):** crearla en *Authentication › Users › Add user* con una contraseña larga y única, marcada como confirmada. Después, en *SQL Editor*, crear su perfil de admin y marcarlo como **principal** (RN-12: ningún otro admin podrá bloquearlo):
```sql
insert into public.profiles (id, full_name, role, is_owner)
select id, '<nombre>', 'admin', true from auth.users where email = '<email>';
-- si el perfil ya existe:
update public.profiles set is_owner = true
where id = (select id from auth.users where email = '<email>');
```

**Datos de producción (decisión 17-dic, #102):** se quedan la cuenta principal de Alicia, **12 técnicos** (con cuenta y contraseña aleatoria que nadie conoce; el admin puede darles una nueva), los **clientes** (solo registros de `clients`: no tienen cuenta) y **órdenes de ejemplo** con fechas relativas al día de la carga. Son datos inventados, los mismos del seed local, **sin** su contraseña `flow-dev-123`. Se cargan una sola vez:
```powershell
node scripts/load-demo-data.mjs            # simulación: muestra el destino y qué crearía
node scripts/load-demo-data.mjs --apply    # carga real (se niega si ya hay técnicos o clientes)
```

**Renovar las órdenes de demo** (#132): las fechas de la carga quedan fijas, así que antes de la entrega (y cuando haga falta) se lanza `refresh-demo-orders.mjs`, con las mismas variables. Conserva técnicos, turnos y clientes; cierra las órdenes abiertas creadas por el admin principal (completa las que están en curso y cancela las no iniciadas) y crea otras nuevas, asignadas dentro de turno (RN-09) y repartidas desde hoy hasta un mes después. Con `--from AAAA-MM-DD` las nuevas abiertas empiezan ese día (hasta un mes después) y no se crea ninguna en curso ni abierta antes. Además, completa el historial: órdenes ya completadas en los laborables de las 4 semanas anteriores, hasta 3 por día contando las que ya haya, también para el técnico de demo, con sus servicios e importes. No borra nada (RN-06) ni toca las órdenes creadas por otros usuarios. La clave `service_role` no se entrega a nadie: lo ejecuta solo Alicia.

```bash
node scripts/refresh-demo-orders.mjs            # simulación: destino, qué cerraría y qué crearía
node scripts/refresh-demo-orders.mjs --apply    # lo aplica
node scripts/refresh-demo-orders.mjs --from 2026-12-21 --apply    # desde el lunes 21
```

**Usuarios de demo del profesorado** (`profiles.is_demo`, sin MFA, RN-14): un **admin de demo** y un **técnico de demo**, distintos de la cuenta principal. Solo los crea y retira el script; desde la app nadie puede marcar ni desmarcar `is_demo`.
```powershell
node scripts/demo-users.mjs create            # simulación
node scripts/demo-users.mjs create --apply    # crea los dos y muestra sus contraseñas UNA sola vez
node scripts/demo-users.mjs remove --apply    # tras el feedback: los retira
```
Guarda las contraseñas en Bitwarden y entrégalas solo en el formulario de la entrega. **Retirar** revoca sesiones, bloquea en Auth y, si el usuario no dejó rastro, lo borra; si dejó historial (órdenes, actividad), como las bajas son lógicas (RN-06), lo bloquea y lo anonimiza («Usuario de demo retirado», email y contraseña inutilizados). Para volver a enseñar la app, `create --apply` genera usuarios nuevos.

Ambos scripts leen la URL y la clave `service_role` de variables de entorno de la terminal (nunca de un archivo del repo) y muestran el host de destino antes de cambiar nada. Comprueba antes de entregar que `flow-dev-123` **no** entra con ningún usuario.

## 4. Vercel

1. *Add New › Project* e importar `aliciaperez01/FLOWFIX` (Vercel detecta Next.js; sin `vercel.json`: la región y la protección se configuran en el panel).
2. *Settings › Environment Variables*, solo en **Production**:

   | Variable | Valor | Pública |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL de Supabase | sí |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | clave `anon` / publishable | sí |
   | `SUPABASE_SERVICE_ROLE_KEY` | clave `service_role` / secret | **no** |

3. *Settings › Functions › Function Region*: **Dublin, Ireland (dub1)**, la más cercana a Supabase (`eu-west-1`, Irlanda). Por defecto Vercel usa Washington (`iad1`), y cada consulta cruzaba el Atlántico: con iad1 las páginas tardaban ~2 s y el modal de detalle 3,3 s; con dub1, ~0,5 s y 0,7 s (#118). El cambio solo se aplica en el siguiente despliegue (*Redeploy*). Si se recrea el proyecto, hay que volver a fijarla.
4. Desplegar y comprobar la URL de **producción** en una ventana de incógnito.
5. *Settings › Deployment Protection*: la URL de producción debe abrirse sin login de Vercel (requisito de la entrega). Con *Standard Protection*, las vistas previas (*preview*) siguen detrás del SSO de Vercel (comprobado el 18-dic): así deben quedarse, porque sus enlaces salen en los PR del repositorio público.
6. Límite de cuerpo de las funciones de Vercel: 4,5 MB. Las fotos ya están limitadas a 4 MB (#78).

## 5. Repositorio

**Público** desde la entrega (decisión 18-dic, #124): se entrega el repositorio original con su historial, Issues y PRs. Antes de abrirlo se auditó el historial completo (sin claves; las previews de Vercel siguen protegidas por SSO). Al hacerlo público: activar *Settings › Code security › Secret scanning* y *Push protection*. Solo Alicia tiene escritura; colaboradores, si los hay, con rol **Read**, nunca Write: escribir en el repo permitiría colar comentarios o instrucciones que los agentes leen como contexto (S8, #111). Comprobar que `claude/`, `.claude/settings.local.json` y los archivos de entorno reales no están versionados.

## 6. Pausa del plan gratuito

Supabase Free pausa el proyecto tras unos 7 días sin actividad. Mientras está pausado la web carga pero no deja iniciar sesión.

- **Aviso automático:** `.github/workflows/supabase-keepalive.yml` hace cada 3 días una consulta mínima con la clave anon (no lee datos: anon no tiene permisos). Requiere dos secretos del repositorio en *Settings › Secrets and variables › Actions*: `SUPABASE_URL` y `SUPABASE_ANON_KEY`. Probarlo con *Actions › Supabase keep-alive › Run workflow*. GitHub desactiva las tareas programadas de repos sin actividad durante 60 días.
- **Si aun así se pausa:** panel de Supabase › *Restore project*. Tarda unos minutos y conserva los datos.

## 7. Comprobación final antes de entregar

Estado a 18-dic (auditoría #117): las casillas marcadas se han comprobado; repetir el día de la entrega las que dependen de datos o de despliegues posteriores.

**Código y pruebas**
- [x] `npm ci` antes de la batería final, para que `node_modules` coincida con el lock (lo que despliega Vercel).
- [x] Batería completa en verde: lint, typecheck, unit, integración, E2E (`--workers=1`) y build.
- [x] CI de `main` en verde.

**Producción** (https://flowfix-gamma.vercel.app)
- [x] La URL abre en incógnito sin login de Vercel (`/login` responde 200) y las previews siguen protegidas por SSO.
- [x] Funciones en `dub1` (Dublín), junto a Supabase (§4).
- [x] El admin de demo y el técnico de demo entran y recorren sus pantallas sin errores de consola.
- [ ] `flow-dev-123` no entra con ningún usuario.
- [x] Registro público rechazado (`enable_signup: false` y panel, #109).
- [x] Subida de una foto desde el móvil: funciona y se ve en el detalle de la orden.
- [ ] `SUPABASE_SERVICE_ROLE_KEY` no aparece en el código del navegador (DevTools › Sources, buscar `service_role`).
- [x] La Action de keep-alive ha corrido en verde al menos una vez.
- [x] Copia de esquema y datos (`supabase db dump --remote` y `--data-only`) del día de la entrega.

**Repositorios**
- [x] Repositorio `FLOWFIX` público, con Secret scanning y Push protection activados (§5).
- [x] README con los 3 agentes, local, esquema/RLS y tabla «Demo» con los correos de prueba; contraseñas entregadas aparte (#124).
- [x] `flowfix-demo` (copia limpia del 17-dic) archivado o borrado para que no haya dos versiones.

## 8. Mantenimiento: fotos huérfanas

Archivos del bucket `work-order-photos` sin fila en la BD (subida interrumpida o borrado fallido). No se ven en la app, pero ocupan espacio. Con `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` del entorno que se quiere revisar en las variables de la terminal:

```bash
node scripts/clean-photo-orphans.mjs           # solo lista (más de 1 h de antigüedad)
node scripts/clean-photo-orphans.mjs --delete  # borra los listados
```

Revisar la lista antes de borrar. Nunca automatizarlo.

Después de publicar: auditoría de seguridad completa (cabeceras, CSP, ZAP contra la URL pública) como epic aparte.
