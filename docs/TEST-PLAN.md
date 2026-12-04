# FlowFix — Plan de pruebas

Versión 0.1 · Fase 0. Lo ejecuta el agente **Testing** (`.claude/agents/testing.md`). Reglas de referencia en `SPEC.md` §4–§5.

## 1. Estrategia

| Nivel | Herramienta | Qué cubre | Ubicación |
|---|---|---|---|
| Unitario | Vitest | Reglas puras de `src/lib/domain` (transiciones, fechas, campos obligatorios) y esquemas de validación | `tests/unit/` |
| Integración | Vitest + Supabase local (CLI) | Server Actions, constraints, triggers y RLS contra una BD de pruebas real | `tests/integration/` |
| E2E | Playwright | Flujos completos por rol en el navegador | `tests/e2e/` |
| Estático | ESLint, `tsc --noEmit` | Calidad y tipos | — |

**Coste**: un test por criterio de aceptación, en el nivel más barato que lo cubra (unitario > integración > E2E). E2E solo para flujos críticos y lo que exige navegador (accesibilidad, teclado). Batería completa una vez por validación, sin repeticiones.

Las pruebas de integración usan una base de datos local/de pruebas con `supabase/seed.sql` o fixtures. Nunca la de producción.

## 2. Criterios generales

Una unidad se considera **aprobada** cuando:
1. Todos sus criterios de aceptación tienen al menos un test que pasa.
2. `lint`, `typecheck` y la batería completa de tests están en verde (sin regresiones).
3. No hay hallazgos de seguridad abiertos.
4. Ningún test se ha desactivado, borrado ni relajado para pasar.

**Datos de test (#39):** los datos de prueba no se pueden borrar (RN-06), así que las baterías de integración y E2E terminan con un `supabase db reset` local (`tests/reset-local-db.ts`; se omite en CI, con `PLAYWRIGHT_BASE_URL` o con `FLOW_KEEP_TEST_DATA=1`). Los tests que cuentan filas globales corren aislados (proyecto `dashboard` de Vitest, después del resto) o se comparan con datos propios.

## 3. Casos por regla de negocio

| Regla | Casos mínimos |
|---|---|
| RN-01 | Asignar a técnico inexistente → error. Asignar a técnico desactivado → error. Crear orden con cliente desactivado → error. Asignar a técnico activo → OK. |
| RN-02 | Completar sin `resolution_notes` / sin `started_at` / sin técnico → error. Completar con todo → OK. Crear sin cliente, título o prioridad → error. |
| RN-03 | `scheduled_end ≤ scheduled_start` → error. `completed_at < started_at` → error. Fechas de inicio/fin de intervención futuras → error. |
| RN-04 | Cada cambio de estado y reasignación crea una fila en `work_order_history` con autor y estados correctos. Alta/edición/baja/cancelación crea fila en `activity_logs`. El historial no se puede editar ni borrar. |
| RN-05 | Técnico no ve órdenes de otro técnico. Técnico no puede reasignar, cancelar ni editar cliente/título. Técnico no accede a rutas admin (UI y Server Actions). Sin sesión → redirección a login. Transiciones no permitidas (§4) → error. |
| RN-06 | No existe acción de borrado físico. Borrar por SQL un cliente/técnico con órdenes → bloqueado por FK. Desactivar conserva historial y órdenes. Órdenes `completed`/`cancelled` no son modificables. |

## 4. Flujos E2E previstos

1. Admin inicia sesión → crea cliente → crea orden → la asigna a un técnico.
2. Técnico inicia sesión → ve solo su orden → la inicia → la completa con notas.
3. Admin ve la orden completada y su historial de estados.
4. Técnico intenta acceder a una URL de admin → acceso denegado.
5. Admin cancela una orden pendiente → no puede modificarse después.

## 5. Seguridad (revisión por unidad)

- Sin secretos en el código ni en los commits; `.env*` ignorados.
- `service_role` nunca en código cliente.
- Entradas validadas en servidor; el rol no se acepta desde el cliente.
- RLS activado y probado con usuarios de cada rol.
- Mensajes de error sin datos sensibles.

## 6. Accesibilidad (E2E)

Comprobaciones básicas en pantallas principales: navegación por teclado, foco visible, etiquetas en formularios, contraste según la paleta (`ARCHITECTURE.md` §6).

## 7. Ciclo de corrección

Testing reporta → Develop corrige → Testing revalida. Máximo **3 ciclos** por unidad; después, el Orchestrator escala a la usuaria con el informe acumulado.
