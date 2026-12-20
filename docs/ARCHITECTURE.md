# FlowFix — Arquitectura técnica

Versión 0.1 · Fase 0. Alcance funcional en `SPEC.md`; datos en `DATABASE.md`; pruebas en `TEST-PLAN.md`.

## 1. Stack

| Capa | Tecnología | Estado actual |
|---|---|---|
| Framework | Next.js **16.4.6** (App Router), React 19.3 | Instalado |
| Lenguaje | TypeScript 5 (`strict`) | Instalado |
| Estilos | Tailwind CSS 4.3 (vía `@tailwindcss/turbopack`) | Instalado |
| Componentes UI | shadcn/ui | **Pendiente** |
| Datos y auth | Supabase (PostgreSQL + Auth, `@supabase/ssr`) | **Pendiente** |
| Tests | Vitest + Testing Library, Playwright | **Pendiente** |
| Control de versiones | GitHub | Repo local inicializado |
| Despliegue | Vercel | **Pendiente** |

`next.config.ts` actual: `cacheComponents: true`, `partialPrefetching: true`, `experimental.agentFeedback: true`, Turbopack con loader de Tailwind. **Next 16 difiere de versiones anteriores**: consultar `node_modules/next/dist/docs/` antes de usar cualquier API (ver `AGENTS.md`).

## 2. Principios

- **Servidor primero**: Server Components para leer datos; Server Actions para mutaciones. Componentes cliente solo donde haya interacción.
- **Defensa en profundidad**: validación en cliente (UX) + servidor (esquema tipado) + base de datos (constraints, triggers, RLS).
- **El rol se obtiene siempre del servidor** (sesión + `profiles`), nunca de parámetros del cliente.
- Persistencia real en Supabase; sin datos simulados en la aplicación.
- Cambios pequeños, tipados y con test.

## 3. Estructura de carpetas

Todo el código de la aplicación vive en `src/` (alias `@/*` → `src/*`). Las carpetas se crean cuando llega su primer archivo; `(existe)` indica lo que ya hay.

```
src/
  app/                     # (existe) App Router
    (auth)/login/          # inicio de sesión
    (admin)/               # área admin (layout con comprobación de rol)
      dashboard/ clients/ technicians/ work-orders/ planning/ activity/
    (technician)/my-orders/
    layout.tsx, page.tsx, globals.css   # (existe)
  components/
    ui/                    # shadcn/ui (generados)
    <dominio>/             # componentes por módulo (clients, work-orders…)
  lib/
    supabase/              # clientes server/browser y sesión
    auth/                  # usuario, rol, guards
    validation/            # esquemas zod de entrada
    domain/                # reglas puras (transiciones, fechas) — testeables sin BD
  types/                   # tipos generados de Supabase
public/                    # estáticos (se crea cuando haga falta; Next exige que esté en la raíz)
supabase/                  # migrations/, seed.sql, config.toml (unidad 1.4)
tests/
  unit/                    # (existe) Vitest
  integration/             # Vitest + Supabase local
  e2e/                     # (existe) Playwright
docs/                      # (existe) documentación
.github/                   # (existe) CI, plantillas de Issue y PR
.claude/                   # (existe) agents/, rules/, hooks/, skills/, settings.json
```

Por módulo de negocio no se crea una carpeta `features/` paralela: las rutas van en `src/app/`, los componentes en `src/components/<dominio>/` y la lógica en `src/lib/`, para que haya un único sitio para cada cosa.

En la raíz quedan solo las configuraciones que las herramientas exigen ahí: `package.json`, `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.mts`, `playwright.config.ts`, `next-env.d.ts`, `AGENTS.md` (lo regenera `next dev`), `CLAUDE.md`, `README.md`.

Las rutas protegidas se comprueban en **cada página y en cada Server Action o acceso a datos** con `requireRole` (validando la sesión con `getUser()`, que detecta sesiones cerradas). El layout y el `proxy` no bastan: Next renderiza layout y página en paralelo, y el proxy solo refresca la sesión y redirige a quien no la tiene.

## 4. Reglas de negocio: dónde se aplican

| Regla (SPEC §5) | `src/lib/domain` | Server Action | BD |
|---|---|---|---|
| RN-01 técnico/cliente válido | — | comprobación previa | FK + trigger de activo |
| RN-02 campos para completar | función pura | validación | CHECK |
| RN-03 fechas coherentes | función pura | validación | CHECK |
| RN-04 trazabilidad | — | inserta `activity_logs` | trigger → `work_order_history` |
| RN-05 permisos por rol | — | guard de rol | RLS |
| RN-06 borrado consistente | — | sin acciones de borrado | FK RESTRICT, sin DELETE en RLS |
| RN-09 turnos y descanso | `src/lib/shifts` (ventanas, horas de la semana, días libres) | aviso previo con `assignable_technicians` / `check_assignment` | `check_assignment` en RPC + trigger en `work_orders` |
| RN-10 recargo fin de semana | `src/lib/billing` (misma fórmula) | — | `weekend_surcharge_rate()`, `earnings_series` |
| RN-11 fotos seguras | `src/lib/photos` (firma, límites) | validación + recodificación con `sharp` | trigger (máx. 3, estado), bucket privado sin políticas |

- **Fechas y zona horaria:** en BD todo es `timestamptz` (UTC). La interfaz muestra y filtra en la zona fija `Europe/Madrid` (`APP_TIME_ZONE`, `src/lib/work-orders/dates.ts`), para que el HTML no dependa de la zona del servidor; los formularios también se interpretan en `Europe/Madrid` (un `datetime-local` de 09:00 es 09:00 en Madrid, esté donde esté el navegador), y al editar se rellenan en esa misma zona.

- **Turnos (F-TEC-3/4, F-PLAN-3):** las constantes de turno (mañana 07–15, tarde 14–22) viven en `src/lib/shifts` y en `shift_window` (BD); sustituyen a `WORKDAY` (8–18 lun–vie) en planificación, huecos, gráficos de #42 y «Técnicos en jornada hoy». Los 7 días se muestran siempre. El eje de la vista Día va de 7:00 a 22:00 (`AXIS` en `src/lib/planning/slots.ts`); sin turno no hay huecos.
- **Filas de Planificación (#63/#65, decisión de Alicia):** en Día y Técnico cada fila empieza con la tarjeta del técnico (`technician-card.tsx`): nombre y n.º de órdenes; debajo teléfono · especialidad (muted); a la derecha el estado con icono y texto — **Trabajando** (hoy: orden `in_progress` o `assigned` que contiene el momento actual; otro día: cualquier orden no cancelada), **Disponible** (turno y no trabajando), **Descanso** (sin turno). Día de referencia: la fecha en Día; en Técnico, hoy si cae en la semana, si no el lunes. Filtro `?status=` (Todos · Trabajando · Disponible · Descanso) en un **desplegable neomórfico** que muestra el estado elegido (#120, decisión de Alicia), conservado al cambiar de vista o fecha. Lista **plegada a 6** (orden Trabajando, Disponible, Descanso, nombre) con «Ver todos (n)» / «Ver menos» en la fila del filtro (`aria-expanded`); «Sin asignar» e «Inactivo» siempre visibles y fuera del recuento (los inactivos solo con «Todos»). **Vista Técnico, celdas compactas** (`technician-day-cell.tsx`): botón con «N órdenes» (o «Descanso») y barra del % del turno ocupado; urgentes con borde rojo e icono; el detalle (turno, órdenes con hora, «En proceso», huecos) en `title` y en un diálogo al pulsar, con enlaces a las órdenes. El «Ver todos» pliega solo las filas (el gráfico de Disponibilidad se retiró el 15-dic, #69). Eje de la vista Día con etiquetas cada 2 h. **Robustez (CI del PR #72):** la cabecera de Día/Técnico solo lleva el selector de vista; la escala de prioridad compacta y la nota de estado (recortable con «…») van en la fila del filtro; las órdenes fuera del eje 7–22 se muestran en una línea junto a la tarjeta (máx. 2 + «+N», detalle en `title`); los inactivos con órdenes cuentan dentro de las 6 filas visibles (primero ellos), para que los datos acumulados no hagan crecer la altura. Con la lista plegada, Día, Semana y Técnico sin scroll vertical a 1280×900 con el seed.
- **Avisos (F-NOT-1):** campana en el menú del técnico con contador (`unread_notifications_count`) leído en el layout; se refresca con `router.refresh()` al navegar, cada 60 s mientras la pestaña está visible y tras marcar avisos como leídos (decisión de Alicia 15-dic); lista en `/my-orders/notifications`. Sin Realtime ni servicios externos.
- **PDF de presupuesto (F-PRE-4):** ruta admin `/activity/quotes/[id]/print` con hoja de estilos `@media print` (A4, sin menú) y botón «Exportar PDF» que llama a `window.print()`. Sin dependencias.
- **Fotos (F-OT-8, RN-11) — defensa en profundidad:**
  1. Interfaz: `<input type="file" accept="image/*" capture="environment">` abre la cámara trasera; **no es una garantía** (se puede saltar desde el navegador). En el cliente se reduce la foto a ≤ 2048 px antes de enviarla (menos datos móviles; el servidor no confía en ello).
  2. Server Action `uploadWorkOrderPhoto`: `requireRole("technician")`, la orden es suya y está `in_progress`, menos de 3 fotos; tamaño ≤ 4 MB; tipo por **firma de bytes** (JPEG, PNG, WebP), nunca por nombre ni `Content-Type`.
  3. Recodificación con `sharp` (dependencia declarada): `limitInputPixels` (≤ 40 MP), `rotate()` según EXIF, redimensionar a ≤ 2048 px y exportar a **WebP** nuevo **sin metadatos** (EXIF/GPS/XMP fuera). Lo que no decodifica como imagen se rechaza. Así no se guarda ningún byte original (ni SVG, HTML, scripts o polyglots).
  4. Guardado: nombre `<work_order_id>/<uuid>.webp` generado en servidor, bucket privado (solo `image/webp`, ≤ 2 MB) vía `service_role` server-only; luego la fila en `work_order_photos` con la sesión del técnico (RLS + trigger, que exige que el objeto exista: no hay filas sin archivo).
  - **Huérfanos (#87):** si el proceso se corta entre subir e insertar, o falla el borrado del objeto, puede quedar un archivo sin fila (privado: sin fila no se firma ni se muestra). `node scripts/clean-photo-orphans.mjs` lista los objetos sin fila de más de 1 h; solo los borra con `--delete`. Lo ejecuta Alicia (DEPLOY §8).
  5. Lectura: URL firmada de 5 min generada tras `requireRole` y comprobar propiedad; `<img>` normal (nunca `dangerouslySetInnerHTML` ni el archivo como documento).
  6. `next.config.ts`: `experimental.serverActions.bodySizeLimit = "4.5mb"` (por defecto 1 MB), el máximo de cuerpo que aceptan las funciones de Vercel: la acción acepta ≤ 4 MB y el margen de 0,5 MB cubre la cabecera multipart, para que una foto de casi 4 MB reciba el mensaje propio y no un error genérico de Next o un 413 de Vercel (decisión de Alicia, 15-dic; antes 8 MB / 9 MB, #78).

## 5. Configuración y secretos

- Variables previstas: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (públicas por diseño, protegidas por RLS), `SUPABASE_SERVICE_ROLE_KEY` (solo servidor, solo si es imprescindible, p. ej. alta de usuarios por el admin).
- Valores en `.env.local` (ignorado por git) y en Vercel. En el repo, solo `.env.example` sin valores.
- La `service_role` nunca se importa en código cliente. Solo la usa `src/lib/supabase/admin.ts` (con `import "server-only"`, que hace fallar el build si se importa desde el cliente), y solo desde Server Actions protegidas con `requireRole("admin")`: alta de usuarios y bloqueo en Supabase Auth (Issue #19). Para todo lo demás, el cliente con la sesión del usuario y RLS.
- En local, `npm run setup:env` escribe las tres variables en `.env.local`; en CI se exportan desde `supabase status`.
- `requireRole` también rechaza perfiles con `is_active = false` (usuario bloqueado → `/login`).
- Admin principal (RN-12, #84): `setUserActiveAction` comprueba `is_owner` **antes** del ban en Supabase Auth, para que la cuenta principal no quede baneada ni un instante; la BD lo garantiza igualmente.

### 5.1 Cabeceras de seguridad HTTP (#85)

`next.config.ts` → `headers()` las envía en todas las rutas: `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` `Permissions-Policy` restrictiva, `Cross-Origin-Opener-Policy: same-origin` y `Cross-Origin-Resource-Policy: same-origin` (#110). `poweredByHeader: false` quita `X-Powered-By`. HSTS lo pone Vercel.

- **CSP sin nonce.** La guía de Next 16 (`content-security-policy.md`) indica que el nonce es incompatible con Partial Prerendering, que FlowFix usa (`cacheComponents` + `partialPrefetching`). Se usa la variante «Without Nonces»: `script-src 'self' 'unsafe-inline'`, porque Next inserta scripts inline con la carga RSC y el script del tema. El resto es estricto: `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, e imágenes y conexiones solo a `'self'` y al origen de Supabase (de `NEXT_PUBLIC_SUPABASE_URL`).
- **Zod sin `eval`:** Zod 4 sondea `Function("")` al crear esquemas, lo que la CSP sin `'unsafe-eval'` registra como violación. `src/lib/validation/zod.ts` ejecuta `z.config({ jitless: true })` y reexporta `z`. **Regla: importar siempre `z` desde `@/lib/validation/zod`, nunca desde `"zod"`.**
- **Riesgo residual aceptado:** `'unsafe-inline'` no frena un XSS por script inline. Se mitiga con el escapado de React y con que no hay HTML con datos del usuario (diagnóstico S0, #83). Si algún día se abandona PPR, pasar a nonce.
- **Otros riesgos aceptados tras ZAP (S7, #110):**
  - **Sin COEP** (`Cross-Origin-Embedder-Policy`): exigiría que Supabase Storage sirva las fotos firmadas con CORP/CORS compatibles y las rompería; COOP y CORP sí se envían.
  - **Sin tokens anti-CSRF propios:** las Server Actions solo aceptan POST y Next compara `Origin` con `Host`; cookies de sesión `SameSite=Lax` y `form-action 'self'` en la CSP.
  - **`Access-Control-Allow-Origin: *` de Vercel** en contenido público prerenderizado: sin credenciales ni datos privados (las rutas privadas redirigen a `/login`).

### 5.2 Límite de peticiones (#99, RN-13)

- **Por qué propio:** el login es una Server Action, así que Supabase Auth recibe la petición desde Vercel y ve su IP; su límite por IP no distingue atacantes y podría bloquear a todos. El límite se aplica en el servidor **antes** de llamar a Supabase.
- **Dónde:** `src/lib/security/rate-limit.ts` (server-only): `checkRateLimit(key, limit, windowSeconds, { consume })` sobre la RPC `check_rate_limit` con el cliente `service_role`; `getClientIp()` toma el primer valor de `x-forwarded-for` (en local, `127.0.0.1`). Claves con hash SHA-256 de email (normalizado) e IP.
- **Login (reservar y devolver):** antes de llamar a Supabase, cada intento **reserva** de forma atómica un hueco en los tres contadores (`check_rate_limit` consumiendo); si alguno se supera, se corta sin llamar a Auth. Así una ráfaga de peticiones simultáneas no puede pasar todas la comprobación (TOCTOU). Si las credenciales son correctas o Auth falla por red, se **devuelve** el hueco (`release_rate_limit`), de modo que solo cuentan los fallos de credenciales. Un intento bloqueado no se devuelve. El mensaje de bloqueo es idéntico exista o no el email (no revela cuentas).
- **Fotos y altas:** se consume antes de procesar (la recodificación con `sharp` es lo más costoso).
- **Si la BD no responde:** login, fotos y altas fallan de forma cerrada (no se hace el trabajo sin límite) con su error genérico; se registra con `logServerError`. Los fallos de red de Supabase Auth no consumen intentos.
- **Tests:** en local y en CI todo llega desde `127.0.0.1`; los tests vacían `rate_limits` (con `service_role`) antes de cada spec o fichero para no acumular contadores.
- **Registro:** los bloqueos se anotan con `logServerError` (tipo y clave con hash, sin email, IP ni contraseña en claro).

### 5.3 Doble factor de administradores (#101, RN-14)

- **Flujo:** tras la contraseña, la sesión es `aal1`. Un admin no demo sin factor TOTP verificado va a `/mfa/setup` (QR y secreto de `supabase.auth.mfa.enroll`, confirmación con un código); con factor, a `/mfa/verify` (`challenge` + `verify`). Al verificar, la sesión pasa a `aal2` y entra en `/dashboard`. Esas dos pantallas y cerrar sesión son lo único accesible en `aal1`.
- **Servidor:** `requireRole("admin")` comprueba, además de `getUser()` y `is_active`, el nivel con `mfa.getAuthenticatorAssuranceLevel()`: si el perfil no es `is_demo` y `currentLevel` no es `aal2`, redirige a `/mfa/setup` o `/mfa/verify` (según `nextLevel`). El login redirige igual tras la contraseña.
- **BD (blindaje):** `current_user_role()` no reconoce como admin una sesión `aal1` de un admin no demo (DATABASE §5), así que RLS y RPC también lo exigen.
- **Límite:** cada código fallido consume `mfa:<user_id>` (5 en 15 min, `checkRateLimit` de §5.2, reservar y devolver como el login).
- **Demo:** `profiles.is_demo` solo lo pone `service_role` (script de #102); un admin de demo entra con contraseña.
- **Recuperación:** sin códigos de recuperación en la app; el factor perdido se borra desde el panel de Supabase (DEPLOY §2).
- **Tests:** las pruebas generan el código TOTP a partir del secreto devuelto por `enroll`, sin servicios externos ni dependencias nuevas (HMAC-SHA1 con `node:crypto`).

## 6. Identidad visual

Referencia visual aprobada (1-dic-2026): [`docs/design/vista-previa.html`](design/vista-previa.html) — ábrela en el navegador; incluye ambos temas y todos los estados. Si este documento y la vista previa discrepan, manda este documento.

Paleta de identidad de FlowFix:

| Color | Código | Uso |
|---|---|---|
| Azul hielo | `#F4FAFF` | Fondo y superficies (tema claro) |
| Gris niebla | `#DEE7E7` | Fondos secundarios, separadores (claro) · texto (oscuro) |
| Lavanda | `#B7ADCF` | Acento, selección, día actual, interacción (ambos temas) |
| Azul pizarra | `#4F646F` | Navegación, botones principales, estructura |
| Grafito | `#535657` | Texto principal e iconos (claro) |
| Noche pizarra | `#1B2225` | Fondo del tema oscuro (derivado de pizarra y grafito) |

Los demás valores del tema oscuro son tonos derivados de esta paleta (§6.2). Colores semánticos solo para prioridad y estados (§6.3), nunca como identidad.

Contraste (aprox., WCAG 2.1):
- Claro: grafito sobre azul hielo ≈ 7:1 · azul hielo sobre azul pizarra ≈ 5.9:1 (botón principal) · lavanda **no apta para texto** (≈ 2:1 sobre azul hielo); grafito sobre lavanda ≈ 3.5:1 solo para texto grande.
- Oscuro: niebla `#DEE7E7` sobre `#1B2225` ≈ 12:1 · texto atenuado `#A7B6BC` sobre `#222B2F` ≈ 7:1.

Estética B2B: sobria, mucho espacio, jerarquía tipográfica clara, sin decoración superflua. Tipografía: **Geist** (texto e interfaz) y **Geist Mono** (códigos de orden, horas, datos tabulares).

### 6.1 Lenguaje de diseño híbrido

Proporción orientativa (no rígida): **50 % minimalismo funcional · 30 % neomorfismo · 20 % glassmorphism**.
Principio: la estética refuerza el uso, no compite con él. Herramienta profesional, no colección de efectos.

| Estilo | Dónde | Cómo |
|---|---|---|
| **Minimalismo funcional** | Tablas, formularios, calendarios/planificación, listados, información densa | Superficies planas, filas fáciles de escanear, jerarquía tipográfica clara, espaciado consistente, estados y acciones identificables sin depender solo del color (icono/texto) |
| **Neomorfismo** | Tarjetas, paneles, botones secundarios, indicadores, controles (toggles, segmentados) | Sombras suaves y dobles (luz arriba-izquierda, sombra abajo-derecha), elevado o hundido, radio moderado; nunca sin borde/contraste suficiente para identificar el control |
| **Glassmorphism** | Modales, paneles flotantes, menús desplegables, navegación contextual, elementos superpuestos | Transparencia controlada, desenfoque moderado, borde fino sutil; opacidad suficiente para leer siempre |

**Ambiente**: fondo azul hielo con variaciones muy sutiles de luz y gradientes lavanda (baja opacidad, fijos, sin animación), para que el vidrio tenga algo sobre lo que destacar sin perjudicar la lectura. Sensación: espacio, ligereza, precisión, sofisticación tecnológica.

### 6.2 Tokens

Tokens semánticos: los componentes usan el **rol** (`--bg`, `--text`…), nunca el código de color, para que el cambio de tema sea solo un cambio de valores. Se definen en `src/app/globals.css` (`:root` = claro, `[data-theme="dark"]` y `prefers-color-scheme: dark` = oscuro) y se exponen a Tailwind con `@theme`.

**Color por tema**

| Token | Claro | Oscuro | Rol |
|---|---|---|---|
| `--bg` | `#F4FAFF` | `#1B2225` | Fondo de página |
| `--surface` | `#F4FAFF` | `#20282C` | Superficie neo (igual o cercana al fondo) |
| `--panel` | `#FFFFFF` | `#222B2F` | Paneles planos: tablas, formularios, tarjetas de orden |
| `--line` | `#DEE7E7` | `#33404A` | Separadores, bordes de tabla |
| `--line-strong` | `#C9D4D6` | `#44535C` | Bordes de inputs y huecos libres |
| `--accent` | `#B7ADCF` | `#B7ADCF` | Acento, día actual, selección |
| `--struct` | `#4F646F` | `#9DB1BB` | Estructura, texto de acción terciaria, barras |
| `--text` | `#535657` | `#DEE7E7` | Texto principal |
| `--text-strong` | `#3F4244` | `#F4FAFF` | Títulos, valores, etiquetas |
| `--muted` | `#4F646F` | `#A7B6BC` | Texto secundario, cabeceras de tabla |
| `--nav-bg` / `--nav-fg` | `#4F646F` / `#F4FAFF` | `#141A1D` / `#DEE7E7` | Navegación lateral |
| Botón principal | fondo `#4F646F`, texto `#F4FAFF` | igual (hover `#5B7280`) | Acción principal |

**Efectos**

| Token | Claro | Oscuro |
|---|---|---|
| `--neo-dark` / `--neo-light` | `rgb(79 100 111 / .16)` / `rgb(255 255 255 / .85)` | `rgb(0 0 0 / .5)` / `rgb(255 255 255 / .045)` |
| Neo elevado | `6px 6px 14px var(--neo-dark), -6px -6px 14px var(--neo-light)` | (mismos valores con los tokens del tema) |
| Neo suave | `3px 3px 7px …, -3px -3px 7px …` (avatares, botón activo de un segmentado, mando del interruptor) | |
| Neo hundido | `inset 3px 3px 7px var(--neo-dark), inset -3px -3px 7px var(--neo-light)` | |
| `--nav-neo-dark` / `--nav-neo-light` | Sombras neo sobre el menú pizarra (interruptor de tema, #51); `rgb(0 0 0 / .3)` / `rgb(255 255 255 / .14)`; se activan con `.flow-side-neo`, que redirige `neo-inset`/`neo-soft` a estos tokens | `rgb(0 0 0 / .6)` / `rgb(255 255 255 / .07)` |
| `--type-plumbing` / `electrical` / `hvac` / `telecom` / `locksmith` / `maintenance` / `other` (#53) | `#2F6FA8` / `#9A7410` / `#23807A` / `#6A55C2` / `#A8466E` / `#4F646F` / `#7A858A` | `#6FA8DC` / `#E2BF45` / `#5CC2BC` / `#B3A4F7` / `#E68AAE` / `#9DB1BB` / `#7D8A90` |
| Vidrio | fondo `rgb(244 250 255 / .72)`, borde `rgb(255 255 255 / .6)` | fondo `rgb(34 43 47 / .7)`, borde `rgb(255 255 255 / .09)` |
| Desenfoque del vidrio | `backdrop-filter: blur(16px) saturate(140%)` + sombra `0 8px 32px` | |
| Fondo ambiental | 3 gradientes radiales lavanda/niebla (≤ 26 %) sobre `--bg` | lavanda ≤ 12 % y pizarra 18 % sobre `--bg` |
| Radios | `--radius-sm` 8px (inputs, chips) · `--radius-md` 12px (botones, tarjetas) · `--radius-lg` 20px (panel de semana, modales) | |
| Foco | `0 0 0 2px var(--bg), 0 0 0 4px var(--struct)`; inputs: anillo lavanda 3px | |
| Espaciado | escala de 4px (4, 8, 12, 16, 20, 24, 28, 32, 48) | |
| Transiciones | 180 ms `ease-out`, solo color, fondo, sombra, opacidad, ancho de la navegación | |

Nunca valores sueltos en componentes: siempre tokens o utilidades derivadas.

### 6.3 Prioridad y estados (colores semánticos)

**Prioridad: escala graduada verde → rojo** (positivo → negativo). Se muestra siempre como **color + forma + texto**: punto en la tabla, franja izquierda de 4px en las tarjetas de la semana, etiqueta (chip) con punto en colas y modales. El texto va en `--text-strong` sobre un tinte del 16 %, nunca en el color de prioridad.

| Prioridad | Token | Claro | Oscuro |
|---|---|---|---|
| Baja | `--p-low` | `#2F8F5B` verde | `#5CC28B` |
| Media | `--p-med` | `#B08A12` amarillo | `#E2BF45` |
| Alta | `--p-high` | `#D06A2B` naranja | `#F09358` |
| Urgente | `--p-urgent` | `#C23B3B` rojo | `#EC6A6A` |

**Orden urgente**: toda la orden queda rodeada por un borde rojo de 2px (`--p-urgent`) con fondo rojo al 10–12 %, en la tabla (fila completa) y en la semana (tarjeta). En la tabla, la celda de prioridad muestra icono de aviso + «URGENTE» en `--err-fg` (`#A23B3B` claro / `#F09A9A` oscuro).

**Orden de las listas de órdenes** (`/work-orders` y `/my-orders`; decisión de Alicia, 20-dic): primero las abiertas —urgentes primero y, dentro, por inicio planificado ascendente (sin fecha, al final)— y después las cerradas (`completed`, `cancelled`), de más reciente a más antigua por inicio planificado (sin fecha, al final), sin adelantar las urgentes. A igualdad, por código.

**Estados de la orden**: no usan la escala de prioridad, para no confundirlas. Siempre etiqueta con icono + texto.

| Estado | Tratamiento |
|---|---|
| Pendiente | Niebla, icono de círculo discontinuo |
| Asignada | Lavanda al 38 %, icono de persona |
| En curso | Pizarra al 22 %, icono de reloj |
| Completada | Verde `--ok-fg` (`#2E6B4E` / `#86D3AC`) al 18 %, icono de check |
| Cancelada | Sin fondo, borde `--line-strong`, texto atenuado y tachado, icono ✕ |

### 6.4 Patrones de interfaz

- **Plegado a 6 (regla general, decisión de Alicia 14-dic, #64):** todo bloque de la página con **más de 6 elementos** (filas, tarjetas, columnas de un gráfico por técnico) se muestra plegado a 6 con un botón real «Ver todos (n)» / «Ver menos» (`aria-expanded`, `aria-controls`), misma constante `COLLAPSED_ROWS` y mismo patrón que Planificación. Aplica a: filas de Planificación, En curso ahora, Técnicos en jornada hoy, Pendientes de asignar y **Carga de trabajo** (vista Día, sigue además el filtro `?status=` y el orden de las filas). **Excepción:** las listas paginadas (órdenes, técnicos, actividad, servicios, presupuestos) siguen con 10 por página. «Inactivo» solo con el filtro «Todos».
- **Tarjetas de cliente** (`/clients`; decisión de Alicia, 20-dic): cada cliente es una tarjeta alta, una por fila y **6 por página** (`CLIENTS_PAGE_SIZE`; el resto de listas siguen con 10). Arriba, nombre y CIF/NIF a la izquierda y estado a la derecha; debajo de un filete, *Contacto*, *Teléfono*, *Email* y *Dirección*, cada dato con icono y etiqueta y sin recortar (si no cabe, salta de línea). En ancho, los cuatro datos van en columnas alineadas entre tarjetas; según se estrecha la lista pasan a dos columnas y a una. Un dato vacío muestra «—». El nombre se recorta con «…» y tooltip en ancho; cuando la lista mide menos de 30rem salta de línea, porque en táctil no hay tooltip. Con 6 tarjetas la página puede tener scroll vertical también a 1280×900. Toda la tarjeta abre el modal de detalle (patrón `compact-list`, #48), donde siguen Editar y Desactivar/Reactivar.

- **Navegación lateral** (`--nav-bg`): icono + texto por sección (Órdenes, Planificación, Clientes, Técnicos, Actividad). Botón para **plegarla en un carril de iconos** (224px ↔ 68px); plegada, cada icono muestra su nombre como etiqueta accesible y `title`. En pantallas ≤ 760px empieza plegada. Sección activa: fondo blanco al 8 % en tema claro (contraste ≈ 4.9:1) y al 14 % en oscuro (≈ 9.3:1), filete izquierdo lavanda y texto al 100 % (el resto al 82 %).
  - **Tamaño de texto** (#120, decisión de Alicia): el ancho desplegado va en `rem` (224px con el texto normal) y los nombres pasan a otra línea si no caben; nunca se recortan.
  - **Móvil, menú desplegado** (#120, decisión de Alicia): se pliega al acceder a una sección y con Escape; mientras está abierto, el contenido queda `inert` y no se ofrece «Saltar al contenido», porque no tendría destino.
  - **Técnico en móvil** (≤ 760px; #132, decisión de Alicia 18-dic; el admin en móvil y el técnico en escritorio no cambian): sin carril. Barra superior fija con el botón de menú a la izquierda y la marca; la barra no se mueve y solo se desplaza el contenido. El menú está oculto del todo y, al abrirlo, sale desde la izquierda por encima del contenido una columna **solo de iconos** (Tareas pendientes, Avisos, tema y cerrar sesión), cada uno de 44px como mínimo y con su nombre accesible y `title`. El número de avisos sin leer se ve también en el botón de menú. Se cierra al acceder a una sección, al tocar fuera y con Escape (el foco vuelve al botón); abierto, el contenido queda `inert`.
- **Ver contraseña** (#132): en el login, para todos los roles, botón con icono de ojo dentro del campo: ojo cerrado con la contraseña oculta y abierto cuando se ve. Empieza oculta, también tras un error. `type="button"`, nombre accesible «Ver contraseña» / «Ocultar contraseña».
- **Interruptor de tema**: botón píldora neo hundida con sol y luna y un mando neo que se desliza. `aria-pressed` = modo oscuro. Por defecto sigue `prefers-color-scheme`; la elección se guarda por usuario en el navegador.
- **Panel del técnico en bento, solo en escritorio** (#122, vista previa aprobada por Alicia 18-dic): en `/my-orders`, vista «Activas», desde 1024 px de ancho (`my-orders-bento.tsx`). Por debajo de 1024 px, y en «Completadas» y «Todas», sigue la lista (`my-orders-list.tsx`). En «Activas», la lista va agrupada con encabezados (decisión de Alicia, 20-dic): *En curso*, *Atrasadas*, *Hoy*, un grupo por cada día próximo y *Sin fecha*; los grupos vacíos no se muestran y las tarjetas no cambian. «Completadas» y «Todas» van sin agrupar. Dos columnas: *En curso* (tarjeta principal: código, prioridad, título, cliente, dirección, horario y «Abrir y completar», que lleva al detalle) y *Hoy* (asignadas de hoy por hora, con «Iniciar» mediante el diálogo de confirmación existente). Debajo, a todo el ancho: *Atrasadas* (asignadas de días anteriores, con «Iniciar»; sin ninguna, el bloque no se muestra) y *Próximos días* (agrupadas por día; las que no tienen fecha, al final como «Sin fecha»). «Hoy» en Europe/Madrid. Urgentes primero dentro de cada bloque salvo en *Hoy*, que va por hora; borde rojo en urgentes; todo título enlaza al detalle; plegado a 6. Mismos datos que la lista: sin consultas nuevas.
- **Panel de administración en bento** (neomorfismo), cada tarjeta con estructura propia:
  - **Sin calendario en el panel** (#51): la Semana y el Mes se quitan del panel y viven solo en Planificación (`/planning`); el panel no usa `?week`, `?view` ni `?month` (conserva `?chart`). Solo «Programadas · semana» enlaza con «Ver planificación →». Bento (decisión de Alicia): columna izquierda Pendientes de asignar (arriba) y En curso ahora (abajo); columna derecha Programadas · semana (arriba) el gráfico Ganancias vs completadas (#49; antes Programadas vs completadas: línea de ganancias sin IVA en € con eje izquierdo sobre columnas suaves de completadas con eje derecho, mismo `?chart`, SVG propio, tabla alternativa para lectores de pantalla) y, debajo, el gráfico circular «Órdenes por tipo» (#53); debajo de ambas, Técnicos en jornada hoy a todo el ancho. Dos columnas solo si el contenido mide ≥ 54rem (container query, para que funcione con el menú desplegado en tablet); por debajo, una columna. Sin huecos a 1280; en una columna a 390 en ese orden (Pendientes, En curso, Programadas, gráfico de líneas, Órdenes por tipo, Técnicos).
  - **Órdenes por tipo** (#53): gráfico circular (donut) en SVG propio, sin dependencias. Cuenta las órdenes no canceladas del periodo del selector `?chart` (Día/Semana/Mes, mismo rango que el gráfico de líneas). Cada sector con su porcentaje; leyenda con nombre, n.º y % (no depende solo del color) y una tabla o texto alternativo para lectores de pantalla. Colores del tema, legibles en claro y oscuro. Sin órdenes en el periodo: estado vacío. El tipo se muestra también en el detalle y en el modal de la orden, y tiene selector en alta y edición.
  - **Técnicos en jornada hoy** (#51): una fila por técnico activo con nombre (`TruncatedText`), estado (*En curso* si tiene en curso una orden de hoy o de varios días que abarca hoy; *Asignada* si tiene órdenes hoy y aún no ha iniciado ninguna (pasa a *En curso* cuando el técnico la inicia); *Libre* si no tiene) y n.º de órdenes de hoy (Europe/Madrid, se consultan por solape con el día). La fila abre un modal (patrón `compact-list`, #48) con sus órdenes del día. Fines de semana: las del día si las hay.
  - **Semana** (Planificación, todo el ancho, `--radius-lg`): navegación anterior/siguiente, selector Día/Semana/Técnico, leyenda de prioridad, una columna hundida por día laborable con carga del día, tarjetas de orden (hora, técnico o «Sin asignar», cliente, intervención, franja de prioridad) y huecos libres con borde discontinuo. Día actual con anillo lavanda. «Sin asignar» en `--err-fg` (no `--p-high`, que no llega a AA en texto pequeño). Desde #51 ya no aparece en el panel. Lun–vie siempre; sáb/dom solo si tienen órdenes. «En curso hoy» y «Completadas» usan siempre el día y la semana actuales.
  - **Planificación** (`/planning`, #32): selector Día / Semana / Técnico por `searchParams`. *Semana* = la del panel a pantalla completa. *Día* = una franja por técnico activo + «Sin asignar» sobre el eje 8:00–18:00. *Técnico* = filas por técnico activo + «Sin asignar» × columnas lun–vie (sáb/dom solo con órdenes), cada celda con sus órdenes y la carga del día. **Huecos libres** (vistas Día y Técnico): franjas ≥ 1 h sin órdenes dentro de la jornada de referencia 8:00–18:00 lun–vie (constante `WORKDAY` en código), por técnico, con borde discontinuo; una orden ocupa `[scheduled_start, scheduled_end)` o 1 h si no tiene fin; las que no tienen fecha no aparecen. **Órdenes de varios días** (decisión de Alicia): aparecen en cada día que abarcan (se consulta por solape con el rango, no solo por `scheduled_start`); el día de inicio ocupa desde su hora hasta el fin de jornada, los intermedios la jornada entera y el día final desde el inicio de jornada hasta `scheduled_end`, con la etiqueta «En proceso» en los días de continuación. Un técnico desactivado con órdenes en el rango aparece en una fila «Inactivo» sin huecos (desactivar no reasigna, así sus órdenes no desaparecen). **Disposición compacta** (decisión de Alicia, en #53): en Día y Técnico el nombre del técnico (o «Sin asignar» / «Inactivo») va arriba, como cabecera de su fila, y debajo su línea de tiempo o sus celdas a todo el ancho; sin columna lateral de nombres. Filas bajas (barras finas, detalle en tooltip o modal) para que, con el seed, ninguna de las dos vistas tenga scroll vertical a 1280×900. A 390 la línea de tiempo puede tener scroll horizontal propio.
  - **Gráficos de Planificación** (#42, F-PLAN-2; decisión de Alicia): **columna lateral bento** a la derecha del calendario con una tarjeta compacta (mismo radio, borde, sombra y separación que el bento del panel): *Carga de trabajo* (columnas apiladas por estado: asignada / en curso / completada; en Día una por técnico, en Semana y Técnico una por día lun–vie). *Disponibilidad* se retiró el 15-dic (decisión de Alicia, #69). Siguen el selector y el rango de la vista; datos de `getPlanningSource` y `slots.ts` (las cifras coinciden con el calendario; sin canceladas). SVG/CSS propio, sin dependencias, tokens de estado §6.3; cada gráfico con resumen textual y tabla para lectores de pantalla. Dos columnas solo por container query cuando el calendario sigue cabiendo sin desbordar; por debajo, los gráficos pasan debajo del calendario en una columna (390). Sin scroll vertical a 1280×900 con el seed; las demás tarjetas no cambian.
  - **Pendientes de asignar**: número grande, cola de las siguientes órdenes con chip de prioridad y botón «Asignar».
  - **En curso hoy**: carga por técnico (avatar + barra hundida + n/total).
  - **Completadas de la semana**: barras por día, el día actual en `--struct`.
  - Responsive: 4 columnas → 2 (≤ 1100px) → 1 (≤ 560px).
- **Tabla de órdenes** (minimalismo): prioridad en la **primera columna**; código en Geist Mono; fechas con cifras tabulares; scroll horizontal propio si no cabe.
- **Formularios** (minimalismo): etiqueta visible, error bajo el campo con icono y texto explicando cómo corregirlo (p. ej. RN-03).
- **Vidrio**: modales (p. ej. «Asignar orden», con chip de prioridad) y menús de acciones flotantes.

### 6.5 Reglas de coherencia y accesibilidad

1. No acumular neomorfismo y vidrio en el mismo elemento sin necesidad.
2. Sin efectos decorativos que dificulten identificar acciones.
3. Contraste AA por encima de la estética; el texto sobre vidrio cumple AA con el fondo más desfavorable.
4. Consistencia: sombras, radios, transparencias, desenfoques y espaciados salen solo de los tokens de §6.2.
5. Todo elemento funcional tiene estados visibles: normal, hover, focus (anillo visible azul pizarra/lavanda, no solo sombra), active y disabled.
6. `prefers-reduced-motion`: sin transiciones ni animaciones no esenciales.
7. Sin soporte de `backdrop-filter` o con `prefers-reduced-transparency`: el vidrio pasa a superficie opaca (`--surface`).
8. Tablas, formularios e información operativa: minimalismo; nada de superficies decorativas.
9. Ambos temas cumplen AA; ningún color se define solo en un tema.
10. Prioridad y estado nunca se comunican solo con color (§6.3).
- **Solo scroll vertical** (#120, decisión de Alicia): ninguna página tiene scroll horizontal, ni a 320 px ni con el texto al 200 %. Los campos y acciones bajan de línea; no se recortan ni se solapan. Los diálogos caben en la pantalla, con scroll vertical propio si hace falta. La vista Semana pasa a lista de días cuando no caben las columnas (menos de 44rem). **Excepción** (decisión de Alicia, 18-dic): la línea de tiempo y la tabla de Planificación (vistas Día y Técnico) conservan su scroll horizontal propio, dentro de su panel.

### 6.6 Logo (Issue #27)

Aprobado el 3-dic-2026 (variante B2·2). **Símbolo**: una «F» de dos alas con degradado índigo → lavanda (`#4C5FD5` → `#9B7BF0`, de abajo-izquierda a arriba-derecha); el ala inferior va al 85 % de opacidad. **Wordmark**: «FlowFix» en Geist, «Flow» 600 + «Fix» 500, sin espaciado extra.

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `--brand-from` / `--brand-to` | `#4C5FD5` / `#9B7BF0` | igual | Degradado del símbolo |
| `--brand-fix` | `#5B47D6` (6:1 sobre `#F4FAFF`) | `#B3A4F7` (6.6:1 sobre `--panel`) | «Fix» sobre superficies |
| `--brand-tile` | `#F4FAFF` | igual | Loseta del símbolo en el menú lateral |
| `--nav-brand-fix` | `#E0DAFC` (4.6:1 sobre `--nav-bg`) | `#B3A4F7` (8:1) | «Fix» en el menú lateral |

- «Flow» usa el color de texto del contexto (`--text-strong` o `--nav-fg`).
- En el menú lateral (fondo pizarra) el símbolo va sobre una **loseta** clara `#F4FAFF` con radio `--radius-sm`, porque el índigo no destaca sobre la pizarra; plegado, solo se ve la loseta.
- Archivos: `public/brand/flowfix-simbolo.svg` (fuente única del trazado) y `src/app/icon.svg`, `apple-icon.png` y `favicon.ico` (Next los sirve solo). En la interfaz el wordmark es texto real (accesible); el símbolo lleva `aria-hidden`.
- Área de respeto: la altura del ala superior alrededor. Tamaño mínimo: símbolo 16 px; logo horizontal 96 px de ancho.
- No se deforma, no se cambia el degradado ni se pone el símbolo sobre fotos o fondos con poco contraste.

## 7. Calidad y CI

- Scripts: `lint`, `typecheck` (`next typegen && tsc --noEmit`, para que los tipos de rutas existan también en un clon limpio), `test` (Vitest), `test:e2e` (Playwright), `build`.
- CI: `.github/workflows/ci.yml` ejecuta en cada PR y push a `main` lint, typecheck, build y Vitest, y después Playwright (chromium). Vercel: fase posterior.
- Control de versiones: flujo Issue → rama → Testing → PR → merge, Conventional Commits y protección de `main`, según `docs/GIT-WORKFLOW.md`.

## 8. Gestión de errores (Issue #26)

Por capas, cada mecanismo para lo suyo. No hay clase `AppError` ni catálogo global: cada módulo conserva sus mensajes y su tipo de estado.

| Capa | Mecanismo | Qué hace |
|---|---|---|
| Petición | `src/proxy.ts` | Solo refresca la sesión y manda a `/login` sin sesión. Si Supabase Auth no responde (red o 5xx), deja pasar la petición: decide el guard de la página (#121). |
| Autenticación / permisos | `requireRole` + RLS | Sin sesión → `/login`; rol ajeno → su área; recurso ajeno → `notFound()` (no se revela que existe). Si no se puede comprobar la sesión o el perfil (red o 5xx), el guard lanza → página de error con «Reintentar»; nunca da acceso (#121). |
| Validación | Zod en `src/lib/validation/*` | Mismo esquema en servidor; errores por campo junto al campo, valores conservados. |
| Server Actions | Estado serializable `{ status, message, … }` | Errores esperados → mensaje en español dentro del diálogo; nunca el texto de la BD. |
| Base de datos | `src/lib/errors/db.ts` → `classifyDbError` | Única traducción de códigos: `42501` forbidden, `P0002`/`PGRST116` not_found, `23505` conflict, `23514`/`P0001` rule, fallo de fetch network (un `TypeError` del propio código no lo es), resto unknown. Cada módulo mapea la categoría a su mensaje (los detalles de regla, como RN-01, siguen en su módulo). |
| Carga de páginas | `queries.ts` lanza → `error.tsx` | `error.tsx` en `(admin)` y `(technician)` (dentro del menú) y en la raíz; `global-error.tsx` si falla el layout raíz. Mensaje en español, «Reintentar» (`retry()`), código de referencia = `digest`. |
| No encontrado | `notFound()` → `not-found.tsx` | 404 propio en español. En rutas dinámicas (`/work-orders/[id]`, `/my-orders/[id]`) la respuesta es HTTP 200 con `noindex`: con Cache Components la shell prerenderizada sale antes de comprobar la petición (docs de Next: streaming «The HTTP contract»). Un 404 real exigiría consultar en Proxy; aceptado como limitación (#43). |
| Registro | `src/lib/errors/log.ts` → `logServerError(operation, error, context?)` + `instrumentation.ts` (`onRequestError`) | Una línea JSON: categoría `FLOW_AUTH|VAL|RES|DB|NET|SYS`, operación, código PG, constraint, `digest`, fecha. Nivel `warn` para lo esperado (`conflict` y `rule`, categoría `FLOW_VAL`); el resto, `error`. En producción sin `message`/`details`/`hint` (pueden llevar datos); en desarrollo, completo. Nunca contraseñas, tokens, cookies, emails ni contenido de formularios. Ningún error se descarta sin registrarse. |

- Lista vacía ≠ error: el estado vacío se muestra como hasta ahora.
- `src/lib/errors/*` es `server-only`; los componentes de error son cliente y solo leen `digest`.
