---
paths:
  - "tests/**"
  - "vitest.config.mts"
  - "playwright.config.ts"
---

# Reglas de pruebas (FlowFix)

Fuente: `docs/TEST-PLAN.md`.

- Ubicación: `tests/unit/` y `tests/integration/` (Vitest, `*.test.ts(x)`), `tests/e2e/` (Playwright, `*.spec.ts`).
- Se valida contra la especificación y los criterios de la Issue, no contra la implementación.
- Prohibido modificar código de producción para que un test pase, y debilitar, borrar o marcar `skip` un test para ocultar un fallo.
- Integración contra Supabase local (Docker) o fixtures; nunca contra datos reales.
- Cada regla RN-xx tiene al menos un caso que intenta saltársela.
