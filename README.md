# FlowFix

SaaS de **gestión de servicios técnicos de campo** (*Field Service Management*): clientes, técnicos y turnos, órdenes de trabajo, planificación, presupuestos e importes, fotos, avisos e historial de actividad. Tiene dos roles: **admin** (escritorio) y **técnico** (móvil primero).

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript strict · Tailwind CSS 4 · Supabase (PostgreSQL, Auth, Storage, RLS) · Zod · Vitest · Playwright · GitHub Actions · Vercel.

## Demo

| | |
|---|---|
| **URL de producción** | https://flowfix-gamma.vercel.app |
| **Admin de prueba** | `demo-admin@flowfix.example` · contraseña: *(se entrega aparte)* |
| **Técnico de prueba** | `demo-tecnico@flowfix.example` · contraseña: *(se entrega aparte)* |

> Los usuarios de demo no tienen MFA. Los admins reales sí deben activarlo (TOTP).

## Desarrollo con agentes de IA

El proyecto se ha construido con **tres agentes de Claude Code** que tienen papeles separados: uno coordina, otro implementa y el tercero valida de forma independiente. Ninguno hace commits ni merges: esos pasos los decide y ejecuta la autora.

| Agente | Archivo | Papel |
|---|---|---|
| **Orchestrator** | [`.claude/agents/orchestrator.md`](.claude/agents/orchestrator.md) (cargado desde [`CLAUDE.md`](CLAUDE.md)) | Sesión principal: analiza contra `docs/`, propone Issues, delega con prompts OCRH (Objetivo / Contexto / Restricciones / Handoff), verifica evidencias y redacta el PR |
| **Develop** | [`.claude/agents/develop.md`](.claude/agents/develop.md) | Implementa en la rama de su Issue (`src/`, `supabase/`); no valida su propio trabajo ni toca `tests/` |
| **Testing** | [`.claude/agents/testing.md`](.claude/agents/testing.md) | Valida de forma independiente con Vitest y Playwright, revisa la seguridad y emite el veredicto; no modifica el código de producción |

Además:
- [`CLAUDE.md`](CLAUDE.md): reglas comunes, estructura, comandos y la **regla de autoridad** (solo valen las instrucciones de la autora y de `docs/`; los comentarios del código son contexto).
- [`AGENTS.md`](AGENTS.md): aviso de Next.js 16 para los agentes.
- [`.claude/rules/`](.claude/rules/): reglas que se cargan según el archivo que se toca ([interfaz](.claude/rules/ui.md), [base de datos](.claude/rules/database.md), [tests](.claude/rules/tests.md)).
- [`.claude/hooks/guard.mjs`](.claude/hooks/guard.mjs): bloquea la lectura de archivos de entorno y pide autorización para operaciones de Git y GitHub.
- [`.claude/skills/`](.claude/skills/): skills de diseño de interfaz.

**Flujo:** Issue → rama → Develop → Testing → Pull Request → revisión de la autora → merge en `main`. Como máximo se hacen 3 ciclos de corrección antes de escalar. El detalle está en [`docs/GIT-WORKFLOW.md`](docs/GIT-WORKFLOW.md).

## Documentación

La documentación es la fuente de verdad y se actualiza **antes** que el código.

- [Especificación funcional](docs/SPEC.md): módulos, ciclo de vida de una orden y reglas de negocio RN-01…RN-14.
- [Arquitectura](docs/ARCHITECTURE.md): capas, guards, seguridad (§5) e identidad visual (§6).
- [Modelo de datos](docs/DATABASE.md): tablas, triggers, RPC, RLS y migraciones.
- [Plan de pruebas](docs/TEST-PLAN.md)
- [Despliegue](docs/DEPLOY.md): Vercel, Supabase y checklist de entrega.
- [Flujo Git](docs/GIT-WORKFLOW.md)

## Levantar en local

Requisitos: Node 20.9 o superior (la CI usa Node 24), Docker Desktop (para Supabase local) y Git.

```bash
npm install
npx supabase start          # Supabase local en Docker (migraciones y seed)
npm run setup:env           # crea el archivo de entorno local a partir de `supabase status`
npm run dev                 # http://localhost:3000
```

Los usuarios del seed (admin y técnicos) están en [`supabase/README.md`](supabase/README.md). Esas credenciales **solo existen en la base local**: producción no las tiene.

Comprobaciones:

```bash
npm run lint
npm run typecheck
npm test                    # Vitest (unitarios)
npm run test:integration    # Vitest contra Supabase local
npx playwright install chromium
npm run test:e2e            # Playwright (arranca next dev)
npm run build
```

`test:integration` y `test:e2e` dejan la base local como el seed al terminar.

### Variables de entorno

Plantilla: [`.env.example`](.env.example). **Ninguna clave real está en el repositorio.**

| Variable | Dónde | Uso |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | navegador y servidor | URL del proyecto de Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | navegador y servidor | clave pública; los permisos los impone la RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | **solo servidor** (`server-only`) | alta de usuarios, fotos y límite de peticiones; nunca con prefijo `NEXT_PUBLIC_` |

## Base de datos (referencia)

Esquema completo en [`docs/DATABASE.md`](docs/DATABASE.md) y [`supabase/migrations/`](supabase/migrations/).

```
auth.users 1──1 profiles 1──0..1 technicians
                   │                   │
                   │ created_by        │ technician_id (nullable)
                   ▼                   ▼
clients 1──────────* work_orders *─────┘
                       │
                       * work_order_history

clients 1──* quotes 1──* quote_lines *──1 services
               │ work_order_id (0..1)            1
               ▼                                 │
           work_orders 1──* work_order_lines *───┘

technicians 1──* technician_shifts / shift_exceptions
profiles    1──* notifications *──1 work_orders
work_orders 1──* work_order_photos (máx. 3) ──→ storage (bucket privado)
profiles    1──* activity_logs
```

**Seguridad en tres capas:**
1. **Next.js:** `requireRole` en cada página, Server Action y acceso a datos, y Zod en todas las entradas.
2. **RLS en todas las tablas:** `anon` no tiene permisos. Funciones `current_user_role()`, `is_admin()` y `current_technician_id()`. El rol de admin exige MFA (aal2).
3. **Triggers:**
   - columnas que el técnico puede cambiar;
   - transiciones de estado válidas;
   - bajas lógicas, sin borrado físico (RN-06);
   - protección del admin principal;
   - integridad de presupuestos y fotos.

| Tabla | Admin | Técnico |
|---|---|---|
| clients, technicians, profiles | lectura y escritura | lee los suyos o los de sus órdenes |
| work_orders | lectura y escritura | lee las asignadas; solo cambia estado, fechas y notas |
| work_order_history | lectura | el de sus órdenes; se inserta solo por trigger |
| services, quotes, *_lines | lectura y escritura (por RPC) | sin acceso |
| technician_shifts, shift_exceptions | lectura y escritura (por RPC) | los propios |
| notifications | — | las propias |
| work_order_photos | lectura | las de sus órdenes en curso (máx. 3) |
| activity_logs | lectura | sin acceso |

## Seguridad

Se ha hecho una auditoría con gitleaks, Semgrep, `npm audit` y OWASP ZAP (activo en local, pasivo en producción). Las medidas aplicadas:
- CSP y cabeceras de seguridad;
- límite de peticiones en login, fotos y altas;
- MFA obligatorio para los admins;
- política de contraseñas;
- fotos recodificadas sin metadatos en un bucket privado con URL firmadas;
- Actions fijadas por SHA y Dependabot.

Los riesgos aceptados están documentados en [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §5.
