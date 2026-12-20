# FlowFix — Especificación funcional

Versión 0.1 · Fase 0 (documental). Alcance inicial (MVP). Todo lo que no aparece aquí queda **fuera de alcance**.

## 1. Producto

FlowFix es una aplicación web SaaS de gestión de servicios técnicos de campo (*Field Service Management*) para empresas de mantenimiento. Centraliza clientes, técnicos, órdenes de trabajo, su asignación y planificación, el seguimiento de las intervenciones y el historial de actividad.

## 2. Roles

| Rol | Descripción |
|---|---|
| **Administrador** (`admin`) | Gestiona clientes, técnicos, órdenes de trabajo y planificación. Ve todo el historial. |
| **Técnico** (`technician`) | Consulta sus órdenes asignadas y actualiza el estado de sus intervenciones. |

Un usuario tiene exactamente un rol. No hay registro público: el administrador da de alta a los usuarios.

## 3. Módulos y funcionalidades

### 3.1 Autenticación
- F-AUTH-1 Inicio y cierre de sesión con email y contraseña (Supabase Auth).
- F-AUTH-2 Sin sesión, solo es accesible la pantalla de inicio de sesión.
- F-AUTH-3 Tras iniciar sesión, cada rol llega a su área (admin → panel; técnico → "Mis órdenes").

### 3.2 Clientes (solo admin)
- F-CLI-1 Listar, buscar, crear, editar clientes. La lista muestra, sin abrir el detalle, nombre, CIF/NIF, estado, persona de contacto, teléfono, email y dirección (6 por página).
- F-CLI-2 Desactivar un cliente (baja lógica). Un cliente desactivado no admite órdenes nuevas, pero conserva su historial.

### 3.3 Técnicos (solo admin)
- F-TEC-1 Listar, crear, editar técnicos (vinculados a un usuario con rol `technician`).
- F-TEC-2 Desactivar un técnico (baja lógica). Un técnico desactivado no puede recibir asignaciones nuevas.
- F-TEC-3 Horario por técnico (decisión de Alicia, 13-dic): **semana tipo** con un turno por día — **mañana 7:00–15:00** o **tarde 14:00–22:00** (Europe/Madrid, 8 h) — y al menos **2 días libres** por semana (RN-09). Se edita en la ficha del técnico.
- F-TEC-4 **Excepciones por fecha** sobre la semana tipo: *libre* (vacaciones, baja, permiso; con motivo) o *turno extra* (mañana o tarde en un día libre), respetando RN-09 en esa semana. Hay técnicos y turnos para cubrir los 7 días de la semana (el seed tiene 12 técnicos).

### 3.4 Órdenes de trabajo
- F-OT-1 (admin) Crear, editar y cancelar órdenes: cliente, título, descripción, prioridad, fechas planificadas.
- F-OT-2 (admin) Asignar / reasignar una orden a un técnico activo. Al crear, editar o asignar, el selector **solo ofrece los técnicos con turno** que cubre la franja de la orden en el día seleccionado (RN-09); si el técnico superaría un límite, se avisa al admin y no se permite la asignación.
- F-OT-3 (admin) Listar y filtrar órdenes por estado, técnico, cliente, prioridad y fechas.
- F-OT-4 (técnico) Listar solo sus órdenes asignadas y ver su detalle. La sección se llama **«Tareas pendientes»** (antes «Mis órdenes»; la ruta `/my-orders` no cambia). En escritorio, las activas se muestran en un panel bento: En curso, Hoy, Atrasadas y Próximos días (#122); en móvil y tablet, la lista agrupada por día (decisión de Alicia, 20-dic). En el detalle, el teléfono permite llamar y la dirección abre Google Maps en otra pestaña.
- F-OT-5 (técnico) Cambiar el estado de sus órdenes: `assigned → in_progress → completed`, añadiendo las notas de resolución.
- F-OT-8 (técnico) **Fotos de la intervención**: hasta **3 fotos** por orden, tomadas con la cámara del móvil, mientras la orden está `in_progress` y en el paso de completarla; después quedan bloqueadas. El técnico puede quitar las suyas mientras la orden siga `in_progress`. El admin las ve en `/work-orders/[id]` (RN-11).
- F-OT-6 Ver el historial de cambios de estado y asignación de una orden (admin: todas, en `/work-orders/[id]`; técnico: las suyas, en `/my-orders/[id]`). El técnico ve el nombre de los técnicos a los que se asignó la orden y «Administración» como autor de los cambios que no son suyos (RPC `list_my_work_order_history`, DATABASE §4).

### 3.5 Planificación (solo admin)
- F-PLAN-1 Vista de órdenes planificadas por fecha y técnico (agenda/lista por días) para ver la carga de trabajo.
- F-PLAN-3 La planificación, los huecos libres, los gráficos de F-PLAN-2 y «Técnicos en jornada hoy» del panel usan los **turnos reales** (F-TEC-3/4) en lugar de la jornada fija lun–vie 8:00–18:00; se muestran los 7 días. En las vistas Día y Técnico cada fila empieza con una **tarjeta de técnico** (nombre; debajo teléfono y especialidad; a la derecha su estado **Trabajando**, **Disponible** o **Descanso**), con **filtro** desplegable Todos · Trabajando · Disponible · Descanso y la **lista plegada a 6** técnicos con «Ver todos (n)» (decisión de Alicia, 13-dic).
- F-PLAN-2 Gráfico de **carga de trabajo** (órdenes por estado) del mismo rango que la vista elegida (Día, Semana o Técnico) (el de disponibilidad se retiró el 15-dic, decisión de Alicia: no era relevante), con los mismos datos que el calendario y sin contar las canceladas.

### 3.6 Historial de actividad (solo admin)
- F-ACT-1 Consulta del registro de actividad (quién hizo qué y cuándo) sobre clientes, técnicos, órdenes y usuarios, en `/activity`, de más reciente a más antigua y paginada. Filtros: tipo de elemento, persona y rango de fechas (Europe/Madrid). Incluye las acciones del técnico (iniciar y completar) y la reactivación como acción propia («activar»).

### 3.7 Usuarios (solo admin)
- F-USR-1 Listar y buscar usuarios (nombre, email, rol, estado).
- F-USR-2 Dar de alta un usuario (admin o técnico) con contraseña temporal que el admin le comunica. La contraseña temporal cumple la misma política que Supabase Auth en producción (#109): al menos 10 caracteres con minúscula, mayúscula, número y símbolo; el formulario lo valida y explica qué falta. Si es técnico, se crea también su ficha en `technicians`. Sin registro público. El alta es todo o nada.
- F-USR-3 Bloquear y desbloquear el acceso (baja lógica en `profiles.is_active` + bloqueo en Supabase Auth). Un usuario bloqueado no inicia sesión y su sesión abierta deja de valer; un técnico bloqueado deja de ser asignable. El admin no puede bloquearse a sí mismo.

### 3.8 Servicios, presupuestos e importes (solo admin, #49)
Viven en Actividad, con pestañas **Registro** (`/activity`), **Servicios** (`/activity/services`) y **Presupuestos** (`/activity/quotes`). Importes en euros, con la base sin IVA, el IVA y el total por separado.
- F-SRV-1 Catálogo de servicios: nombre, descripción, precio unitario sin IVA y % de IVA (21 por defecto). Alta, edición y baja lógica (desactivar y reactivar). Un servicio desactivado no se puede añadir a líneas nuevas.
- F-PRE-1 Presupuesto con código legible (`PRE-0001`), cliente activo, notas y líneas (servicio, cantidad, precio unitario e IVA), con base, IVA y total calculados. Listado compacto (#48) filtrable por estado y cliente.
- F-PRE-2 Estados `draft → sent → accepted | rejected`. Solo se edita en `draft`; enviar exige al menos una línea. `accepted` y `rejected` son finales.
- F-PRE-3 Aceptar un presupuesto pide título, tipo, prioridad y fechas planificadas opcionales y crea la orden de trabajo con las líneas copiadas, en una sola transacción. El presupuesto queda enlazado a la orden y la orden muestra su presupuesto de origen.
- F-OT-7 Líneas de servicio en la orden (admin): se añaden, cambian o quitan mientras la orden no esté `completed` ni `cancelled`. El importe de la orden es la suma de sus líneas.
- F-PRE-4 **Exportar presupuesto a PDF**: vista imprimible de un presupuesto (código, cliente, fecha, líneas, base, IVA y total) con el botón «Exportar PDF» (impresión del navegador → «Guardar como PDF»). Solo admin.
- F-PRE-5 **Recargo de fin de semana** (RN-10): las órdenes programadas en sábado o domingo llevan una línea automática «Recargo fin de semana (25 %)». Cuenta en el importe de la orden y en las ganancias.
- F-PAN-1 Gráfico del panel «Ganancias vs completadas»: ganancias = suma de la base sin IVA de las órdenes `completed`, agrupadas por `completed_at` (Europe/Madrid), con el selector Día/Semana/Mes (`?chart`). Una línea en € (eje izquierdo) sobre columnas con el n.º de completadas (eje derecho). Sustituye a «Programadas vs completadas».

### 3.9 Avisos (técnico)
- F-NOT-1 Aviso **dentro de la app** cuando se asigna (o reasigna) una orden a un técnico: campana con contador de no leídos en el menú y lista de avisos con enlace a la orden, primero los no leídos (del más reciente al más antiguo) y después los leídos (empezando por los últimos que se leyeron); se marcan como leídos al abrirlos o con «Marcar todo como leído». Sin email ni push. El contador se actualiza al navegar, cada 60 s y al marcar avisos como leídos.

## 4. Ciclo de vida de una orden

```
pending ──asignar──▶ assigned ──iniciar──▶ in_progress ──completar──▶ completed
   │                    │  ▲                    │
   │                    └──┘ reasignar          │
   └──────────── cancelar (admin) ◀─────────────┘──▶ cancelled
```

| Estado | Significado |
|---|---|
| `pending` | Creada, sin técnico. |
| `assigned` | Con técnico asignado, no iniciada. |
| `in_progress` | El técnico ha iniciado la intervención. |
| `completed` | Finalizada con los campos obligatorios. Estado final. |
| `cancelled` | Cancelada por un admin. Estado final. |

Transiciones permitidas:

| Desde → Hacia | Quién |
|---|---|
| `pending → assigned` | admin (al asignar técnico) |
| `assigned → assigned` (reasignar) | admin |
| `assigned → pending` (desasignar) | admin |
| `assigned → in_progress` | técnico asignado |
| `in_progress → completed` | técnico asignado |
| `pending / assigned / in_progress → cancelled` | admin |

Cualquier otra transición se rechaza. `completed` y `cancelled` no se pueden modificar.

## 5. Reglas de negocio

- **RN-01 Técnico válido.** No se puede asignar una orden a un técnico inexistente ni desactivado. Tampoco crear órdenes para clientes inexistentes o desactivados.
- **RN-02 Campos obligatorios para completar.** Una orden solo pasa a `completed` si tiene técnico asignado, `started_at`, `completed_at` y `resolution_notes` no vacío. Para crearla son obligatorios cliente, título y prioridad.
- **RN-03 Fechas coherentes.** `scheduled_end > scheduled_start` si ambas existen; `completed_at ≥ started_at`; `started_at` y `completed_at` no pueden ser futuras respecto al momento del registro.
- **RN-04 Trazabilidad.** Todo cambio de estado (incluidas asignación y reasignación) genera un registro en `work_order_history` con estado anterior, nuevo, autor y fecha. Las acciones de alta, edición, baja y cancelación generan una entrada en `activity_logs`. Ambos registros son de solo inserción.
- **RN-05 Permisos por rol.** Los permisos dependen del rol guardado en `profiles`, comprobado en servidor y en base de datos (RLS), nunca solo en la interfaz. Un técnico solo lee y actualiza sus órdenes asignadas y solo con las transiciones de §4.
- **RN-06 Borrado consistente.** No hay borrado físico de clientes, técnicos ni órdenes desde la aplicación: se usan bajas lógicas (`is_active = false`) y cancelación. Las claves foráneas impiden borrar registros referenciados. El historial nunca se borra.
- **RN-07 Precios solo para el admin.** El técnico nunca ve servicios, presupuestos, líneas ni importes, ni en la interfaz ni en la base de datos (RLS).
- **RN-08 Precios congelados.** Cada línea guarda una copia del nombre, el precio y el IVA del servicio. Cambiar o desactivar un servicio no altera presupuestos ni órdenes existentes.
- **RN-09 Turnos y descanso.** Solo se asigna una orden a un técnico si cada día que abarca cae dentro de su turno de ese día (semana tipo + excepciones), si con ella no supera **40 h** de órdenes en la semana (lunes a domingo, Europe/Madrid; una orden sin fin cuenta 1 h; sin canceladas) y si conserva **2 días libres** en esa semana. Se comprueba en la interfaz (aviso al admin) y en la base de datos (bloqueo).
- **RN-10 Recargo de fin de semana.** Si `scheduled_start` cae en sábado o domingo (Europe/Madrid), la orden suma un recargo del **25 %** de su base sin IVA (y de su IVA), como línea aparte calculada. El porcentaje es una única constante en BD y en código.
- **RN-12 Admin principal protegido (#84).** Existe un único **admin principal** (la cuenta propietaria). Ningún otro administrador puede bloquearlo, revocar sus sesiones, quitarle el rol de admin ni retirarle la condición de principal, ni desde la app ni por la API. La marca de principal solo se asigna desde SQL (panel de Supabase o migración), nunca desde la app. El resto de administradores conservan sus permisos (incluido crear otros admins).
- **RN-13 Límite de peticiones (#99).** El servidor limita, antes de hacer el trabajo: **login fallido** 5 en 15 min por email + IP del cliente, 20 en 15 min por IP y 30 en 1 h por email (solo cuentan los fallos; un login correcto no reinicia el contador); **subida de fotos** 10 en 10 min por técnico; **alta de usuarios** 10 en 1 h por admin. Superado el límite no se llama a Supabase Auth ni se procesa nada y se muestra un mensaje claro; en el login, «Demasiados intentos. Espera unos minutos.», idéntico exista o no el email. La IP es la del cliente (primer valor de `x-forwarded-for` que pone Vercel), no la del servidor.
- **RN-14 Doble factor para administradores (#101).** Todo administrador debe usar MFA con app de autenticación (TOTP): sin factor activado, tras la contraseña solo puede activarlo; con factor, debe introducir el código de 6 dígitos. Hasta entonces no accede a nada de admin, ni desde la app ni por la API. **Excepción:** los usuarios de demo para evaluación (`is_demo`), que entran solo con contraseña y conservan el resto de restricciones (RN-12). Los técnicos no usan MFA. La verificación del código tiene límite de intentos (RN-13: 5 fallos en 15 min por usuario). Si se pierde el dispositivo, el factor se borra desde el panel de Supabase; la app no tiene códigos de recuperación.
- **RN-11 Fotos seguras.** Las fotos solo las sube el técnico asignado, de su orden, como máximo 3. El servidor valida el contenido real (JPEG/PNG/WebP por firma, ≤ 4 MB, dimensiones acotadas), **recodifica** la imagen (elimina metadatos EXIF/GPS y cualquier contenido incrustado) y la guarda en almacenamiento privado con nombre generado; se sirven solo con URL firmada de corta duración tras comprobar el rol. La cámara (`capture`) es solo una ayuda de la interfaz, no una garantía de seguridad.

## 6. Requisitos no funcionales

- Interfaz en español, B2B, clara y profesional, con la identidad visual de `ARCHITECTURE.md` §6.
- Tema claro y oscuro, con interruptor visible; por defecto, el del sistema. La elección se recuerda en el navegador del usuario.
- La prioridad de las órdenes se distingue de un vistazo (escala verde → rojo, con texto) y las urgentes destacan en todas las vistas.
- Accesibilidad: contraste WCAG 2.1 AA, navegación por teclado, foco visible, formularios etiquetados.
- Responsive: admin pensado para escritorio; técnico usable en móvil.
- Seguridad: sin secretos en el repositorio; validación en servidor; RLS activado en todas las tablas.
- Persistencia real en Supabase (no datos simulados en la aplicación).

## 7. Fuera de alcance (MVP)

Facturación (facturas, cobros), inventario/materiales, firma del cliente, adjuntos que no sean fotos de la cámara (F-OT-8), avisos por email o push (solo dentro de la app, F-NOT-1), festivos, geolocalización, multiempresa (multi-tenant), portal del cliente, informes exportables salvo el PDF de presupuesto (F-PRE-4), app nativa.
