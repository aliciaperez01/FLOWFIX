# FlowFix — Flujo de trabajo con Git y GitHub

Versión 0.1 · 1-dic-2026. Obligatorio para todas las unidades de trabajo.

```
GitHub Issue → Rama → Implementación (Develop) → Testing → Pull Request → Revisión (Alicia) → Merge en main
```

## 1. Rama principal

- `main` es la rama estable: solo contiene código integrado y validado.
- No se desarrolla ni se hacen commits directamente sobre `main`.
- Los cambios llegan a `main` únicamente mediante Pull Requests aprobados.

## 1.1 Issues y sub-issues (decisión de Alicia, 13-dic)

- Cada bloque de trabajo es una **Issue padre** (título `epic: …`) con el objetivo y el orden; cada unidad es una **sub-issue** suya (sub-issues de GitHub: `gh api -X POST repos/<owner>/<repo>/issues/<padre>/sub_issues -F sub_issue_id=<id>`, donde `id` es el id interno de la Issue, no su número).
- Rama, Testing y PR van por sub-issue (`Closes #<sub-issue>`). La Issue padre se cierra cuando todas sus sub-issues están cerradas.
- Si una sub-issue se adelanta dentro de otra rama, su PR la cierra también (`Closes #a, Closes #b`).

## 2. Ramas de trabajo

Cada Issue tiene su propia rama, creada desde `main` actualizado: `tipo/numero-issue-descripcion` (breve, descriptiva, kebab-case, vinculada a su Issue).

| Prefijo | Uso |
|---|---|
| `feat/` | Nuevas funcionalidades |
| `fix/` | Correcciones |
| `test/` | Tareas centradas en pruebas |
| `docs/` | Documentación |
| `chore/` | Configuración y mantenimiento |

Ejemplo: `feat/15-work-orders-management`.

## 3. Commits (Conventional Commits)

Formato: `tipo(ambito): descripcion`.

| Tipo | Uso |
|---|---|
| `feat` | Nueva funcionalidad |
| `fix` | Corrección de errores |
| `test` | Pruebas |
| `docs` | Documentación |
| `style` | Formato sin alterar comportamiento |
| `refactor` | Reorganización interna |
| `chore` | Mantenimiento y configuración |
| `build` | Dependencias y sistema de construcción |
| `ci` | Integración continua |

Ejemplos: `feat(work-orders): add work order creation` · `fix(auth): prevent unauthorized access` · `test(clients): add client validation tests` · `docs(architecture): document application structure` · `chore(deps): update development dependencies`.

Reglas:
- Cada commit representa un cambio coherente y acotado; no se mezclan funcionalidades independientes.
- Prohibidos mensajes genéricos (`update`, `changes`, `fixes`).
- Sin secretos, credenciales ni archivos temporales.
- En la revisión de un PR se leen también los **comentarios** del diff (un comentario puede presentar como decisión de Alicia algo que no lo es) y, con más cuidado, los cambios en `CLAUDE.md`, `AGENTS.md`, `.claude/` y `docs/`, que son instrucciones para los agentes. El workflow `instruction-files.yml` avisa en el PR cuando cambian.
- Nunca commits automáticos: antes se revisan `git status` y `git diff --staged`, y se hace solo con autorización de Alicia.

## 4. GitHub Issues

Cada unidad de trabajo tiene una Issue pequeña y concreta, implementable y validable de forma independiente, con:

- Título descriptivo.
- Objetivo.
- Contexto.
- Alcance.
- Restricciones.
- Criterios de aceptación (verificables, referenciados a `SPEC.md` / `TEST-PLAN.md`).
- Dependencias o bloqueos.
- Agente responsable.

Etiquetas: `feature`, `bug`, `testing`, `documentation`, `maintenance`, `blocked`, `ready-for-review`.

Plantillas: `.github/ISSUE_TEMPLATE/unidad-de-trabajo.md` y `error.md`.

## 5. Pull Requests

Cada rama se integra con un Pull Request hacia `main` que incluye:

- Issue relacionada: `Closes #numero`.
- Resumen de los cambios.
- Archivos o áreas afectadas.
- Pruebas ejecutadas (`lint`, `typecheck`, `test`, `test:e2e`) y su resultado.
- Resultado de Testing (veredicto e informe).
- Limitaciones o decisiones pendientes.

**No se integra** un PR si:
- Los tests fallan.
- El typecheck falla.
- El lint falla.
- Testing ha detectado errores críticos o bloqueantes.
- No se cumplen los criterios de aceptación.

Plantilla: `.github/pull_request_template.md`. CI (`.github/workflows/ci.yml`) ejecuta lint, typecheck, Vitest y Playwright en cada PR.

## 6. Responsables en el flujo

| Paso | Responsable |
|---|---|
| Redactar la Issue y crearla (con autorización) | Orchestrator |
| Crear la rama desde `main` (con autorización) | Orchestrator, o Alicia con los comandos que se le dan |
| Implementar en la rama | Develop |
| Validar en la misma rama | Testing |
| Commits | Con autorización de Alicia, según §3 |
| Redactar el PR con el informe de Testing | Orchestrator |
| Revisión y merge | Alicia |

## 7. Operaciones de Git protegidas

- Antes de cualquier operación de Git: revisar `git status`, rama actual, últimos commits, ramas locales/remotas y remoto configurado.
- Sin autorización expresa de Alicia **nadie** hace `reset`, `rebase`, `checkout`/`switch`, `commit`, `push` ni `merge`, ni crea ramas, Issues o PRs.
- Ninguna operación puede perder ni sobrescribir cambios existentes.
- Develop y Testing trabajan en la rama ya activa y nunca cambian de rama por su cuenta.
- El hook `.claude/hooks/guard.mjs` hace que Claude Code pida confirmación antes de ejecutar estas operaciones (y de crear o cerrar Issues, PRs y etiquetas con `gh`).
