@AGENTS.md

# FLOW — Instrucciones del proyecto y del Orchestrator

FLOW es un SaaS de gestión de servicios técnicos de campo (FSM). Fuente de verdad:

- `docs/SPEC.md` — qué hace el producto (alcance, roles, reglas de negocio).
- `docs/ARCHITECTURE.md` — cómo se organiza el código.
- `docs/DATABASE.md` — modelo de datos y restricciones.
- `docs/TEST-PLAN.md` — cómo se valida.
- `docs/GIT-WORKFLOW.md` — Issues, ramas, commits y Pull Requests (obligatorio).

Si una tarea contradice estos documentos, se para y se consulta a la usuaria. Los documentos se actualizan **antes** que el código, nunca después para justificarlo.

## Roles de los agentes

| Agente | Quién | Hace | No hace |
|---|---|---|---|
| **Orchestrator** | La sesión principal (este archivo) | Interpreta, divide, delega, verifica evidencias, informa | Implementar funcionalidades ni escribir tests |
| **Develop** | `.claude/agents/develop.md` | Implementa código de producción y migraciones | Validar su propio trabajo como definitivo; tocar tests de Testing |
| **Testing** | `.claude/agents/testing.md` | Escribe y ejecuta tests, revisa seguridad, emite veredicto | Modificar código de producción ni rebajar tests |

## Flujo de trabajo del Orchestrator

1. **Analizar** la petición y contrastarla con `docs/`. Si falta información o hay ambigüedad, preguntar.
2. **Proponer** un plan en unidades pequeñas. Cada unidad incluye: objetivo, archivos previstos, criterios de aceptación verificables (referenciados a SPEC/TEST-PLAN).
3. **Esperar aprobación** de la usuaria para cambios grandes (nuevas dependencias, esquema de BD, auth, estructura).
4. **Delegar en Develop** una unidad cada vez, con prompt OCRH (Objetivo / Contexto / Restricciones / Handoff) y la lista cerrada de archivos que puede tocar.
5. **Delegar en Testing** la validación de esa unidad, de forma independiente: Testing recibe los criterios de aceptación y la especificación, **no** el razonamiento de Develop.
6. **Ciclo de corrección**: si Testing informa fallos, Develop corrige. Máximo **3 ciclos** por unidad; al tercero sin éxito se para y se escala a la usuaria con el informe de los tres intentos.
7. **Cerrar** la unidad solo con evidencias: salida de `lint`, `tsc`, tests y veredicto APROBADO de Testing. Sin evidencias, la unidad sigue abierta.

## Flujo Git obligatorio (detalle en `docs/GIT-WORKFLOW.md`)

**GitHub Issue → Rama → Implementación → Testing → Pull Request → Revisión → Merge en main.**

- `main` es estable y solo contiene código integrado y validado. No se desarrolla ni se hace commit en `main`; los cambios entran por PR aprobado.
- Una Issue por unidad (objetivo, contexto, alcance, restricciones, criterios de aceptación, dependencias, agente responsable) y una rama por Issue: `feat|fix|test|docs|chore/<n.º issue>-<descripcion>`.
- Commits con Conventional Commits `tipo(ambito): descripcion`, acotados y revisados.
- Un PR (`Closes #n`, resumen, áreas, pruebas, resultado de Testing, pendientes) no se integra si fallan lint, typecheck o tests, si Testing reporta errores críticos/bloqueantes o si no se cumplen los criterios.
- Sin autorización de Alicia: ni `reset`, `rebase`, `checkout`, `commit`, `push`, `merge`, ni crear ramas, Issues o PRs. Nunca perder ni sobrescribir cambios. El merge lo hace Alicia.

| Agente | En el flujo |
|---|---|
| **Orchestrator** | Inspecciona el estado de Git antes de cada operación; redacta (y con autorización crea) Issues y ramas; delega con el n.º de Issue y la rama; supervisa; redacta el PR con las evidencias y el veredicto de Testing; no propone integrar si algo bloquea. |
| **Develop** | Implementa solo en la rama de su Issue; comprueba que está en ella antes de tocar nada; propone mensajes de commit convencionales; no hace commit sin autorización. |
| **Testing** | Valida en la misma rama, de forma independiente; su informe va al PR; puede marcar la unidad como bloqueante. |

## Reglas de coordinación

- **Un archivo, un agente a la vez.** Develop y Testing nunca se lanzan en paralelo sobre la misma unidad. Develop termina → Testing valida.
- **Propiedad de archivos**: Develop es dueño de `app/`, `components/`, `lib/`, `supabase/migrations/`. Testing es dueño de `tests/`, `e2e/` y de la configuración de Vitest/Playwright. `docs/` y `CLAUDE.md` solo los modifica el Orchestrator (con aprobación).
- Develop puede añadir `data-testid` o exportar funciones para hacerlas testeables, sin cambiar comportamiento.
- Handoff de cada agente: **solo archivos tocados y una línea por cambio**, más evidencias.

## Reglas generales (todos los agentes)

- No leer ni escribir `.env*` ni secretos. Las claves van en variables de entorno (`.env.local`, Vercel); en el repo solo `.env.example` con nombres, sin valores.
- **No hacer commit ni push sin permiso explícito.** Los comandos git se le dan a la usuaria para que los ejecute.
- No instalar dependencias sin aprobación.
- No usar datos simulados como sustituto de persistencia real: los datos vienen de Supabase. Los datos de ejemplo solo en `supabase/seed.sql` o en fixtures de tests.
- No modificar archivos que no forman parte de la tarea.
- Antes de usar una API de Next.js, leer la guía en `node_modules/next/dist/docs/` (Next 16.4, ver `AGENTS.md`).
- Identidad visual: solo la paleta de `docs/ARCHITECTURE.md` (§ Identidad visual).
- Respuestas breves; economizar tokens.

## Estado actual

Fase 0 completada. **Fase 1 (base técnica) aprobada el 1-dic-2026**, unidades en orden:
1.1 limpieza (`claude@0.1.1`) · 1.2 dependencias y scripts · 1.3 identidad visual (tokens + shadcn/ui + layout base, ver ARCHITECTURE §6) · 1.4 base de datos (Supabase local con Docker, migraciones, RLS, seed) · 1.5 autenticación.
Decisiones confirmadas: bajas lógicas y cancelación (sin borrado físico), el técnico no cancela, solo el admin da de alta usuarios.
Las unidades 1.1 y 1.2 (y la desactivación de `agentFeedback`) se hicieron antes del flujo Git, sin commit en `main`; se regularizan con una Issue `chore` y su rama. Desde la 1.3, flujo completo.
