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
- F-CLI-1 Listar, buscar, crear, editar clientes.
- F-CLI-2 Desactivar un cliente (baja lógica). Un cliente desactivado no admite órdenes nuevas, pero conserva su historial.

### 3.3 Técnicos (solo admin)
- F-TEC-1 Listar, crear, editar técnicos (vinculados a un usuario con rol `technician`).
- F-TEC-2 Desactivar un técnico (baja lógica). Un técnico desactivado no puede recibir asignaciones nuevas.

### 3.4 Órdenes de trabajo
- F-OT-1 (admin) Crear, editar y cancelar órdenes: cliente, título, descripción, prioridad, fechas planificadas.
- F-OT-2 (admin) Asignar / reasignar una orden a un técnico activo.
- F-OT-3 (admin) Listar y filtrar órdenes por estado, técnico, cliente, prioridad y fechas.
- F-OT-4 (técnico) Listar solo sus órdenes asignadas y ver su detalle.
- F-OT-5 (técnico) Cambiar el estado de sus órdenes: `assigned → in_progress → completed`, añadiendo las notas de resolución.
- F-OT-6 Ver el historial de cambios de estado y asignación de una orden (admin: todas, en `/work-orders/[id]`; técnico: las suyas, en `/my-orders/[id]`). El técnico ve el nombre de los técnicos a los que se asignó la orden y «Administración» como autor de los cambios que no son suyos (RPC `list_my_work_order_history`, DATABASE §4).

### 3.5 Planificación (solo admin)
- F-PLAN-1 Vista de órdenes planificadas por fecha y técnico (agenda/lista por días) para ver la carga de trabajo.
- F-PLAN-2 Gráficos de **carga de trabajo** (órdenes por estado) y **disponibilidad** (ocupado/libre en la jornada 8:00–18:00 lun–vie) del mismo rango que la vista elegida (Día, Semana o Técnico), con los mismos datos que el calendario y sin contar las canceladas.

### 3.6 Historial de actividad (solo admin)
- F-ACT-1 Consulta del registro de actividad (quién hizo qué y cuándo) sobre clientes, técnicos, órdenes y usuarios, en `/activity`, de más reciente a más antigua y paginada. Filtros: tipo de elemento, persona y rango de fechas (Europe/Madrid). Incluye las acciones del técnico (iniciar y completar) y la reactivación como acción propia («activar»).

### 3.7 Usuarios (solo admin)
- F-USR-1 Listar y buscar usuarios (nombre, email, rol, estado).
- F-USR-2 Dar de alta un usuario (admin o técnico) con contraseña temporal que el admin le comunica. Si es técnico, se crea también su ficha en `technicians`. Sin registro público. El alta es todo o nada.
- F-USR-3 Bloquear y desbloquear el acceso (baja lógica en `profiles.is_active` + bloqueo en Supabase Auth). Un usuario bloqueado no inicia sesión y su sesión abierta deja de valer; un técnico bloqueado deja de ser asignable. El admin no puede bloquearse a sí mismo.

### 3.8 Servicios, presupuestos e importes (solo admin, #49)
Viven en Actividad, con pestañas **Registro** (`/activity`), **Servicios** (`/activity/services`) y **Presupuestos** (`/activity/quotes`). Importes en euros, con la base sin IVA, el IVA y el total por separado.
- F-SRV-1 Catálogo de servicios: nombre, descripción, precio unitario sin IVA y % de IVA (21 por defecto). Alta, edición y baja lógica (desactivar y reactivar). Un servicio desactivado no se puede añadir a líneas nuevas.
- F-PRE-1 Presupuesto con código legible (`PRE-0001`), cliente activo, notas y líneas (servicio, cantidad, precio unitario e IVA), con base, IVA y total calculados. Listado compacto (#48) filtrable por estado y cliente.
- F-PRE-2 Estados `draft → sent → accepted | rejected`. Solo se edita en `draft`; enviar exige al menos una línea. `accepted` y `rejected` son finales.
- F-PRE-3 Aceptar un presupuesto pide título, tipo, prioridad y fechas planificadas opcionales y crea la orden de trabajo con las líneas copiadas, en una sola transacción. El presupuesto queda enlazado a la orden y la orden muestra su presupuesto de origen.
- F-OT-7 Líneas de servicio en la orden (admin): se añaden, cambian o quitan mientras la orden no esté `completed` ni `cancelled`. El importe de la orden es la suma de sus líneas.
- F-PAN-1 Gráfico del panel «Ganancias vs completadas»: ganancias = suma de la base sin IVA de las órdenes `completed`, agrupadas por `completed_at` (Europe/Madrid), con el selector Día/Semana/Mes (`?chart`). Una línea en € (eje izquierdo) sobre columnas con el n.º de completadas (eje derecho). Sustituye a «Programadas vs completadas».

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

## 6. Requisitos no funcionales

- Interfaz en español, B2B, clara y profesional, con la identidad visual de `ARCHITECTURE.md` §6.
- Tema claro y oscuro, con interruptor visible; por defecto, el del sistema. La elección se recuerda en el navegador del usuario.
- La prioridad de las órdenes se distingue de un vistazo (escala verde → rojo, con texto) y las urgentes destacan en todas las vistas.
- Accesibilidad: contraste WCAG 2.1 AA, navegación por teclado, foco visible, formularios etiquetados.
- Responsive: admin pensado para escritorio; técnico usable en móvil.
- Seguridad: sin secretos en el repositorio; validación en servidor; RLS activado en todas las tablas.
- Persistencia real en Supabase (no datos simulados en la aplicación).

## 7. Fuera de alcance (MVP)

Facturación (facturas, cobros), inventario/materiales, firma del cliente, adjuntos/fotos, notificaciones, geolocalización, multiempresa (multi-tenant), portal del cliente, informes exportables, app nativa.
