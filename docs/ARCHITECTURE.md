# FLOW — Arquitectura técnica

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
public/                    # (existe) estáticos; Next exige que esté en la raíz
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

En la raíz quedan solo las configuraciones que las herramientas exigen ahí: `package.json`, `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`, `playwright.config.ts`, `next-env.d.ts`, `AGENTS.md` (lo regenera `next dev`), `CLAUDE.md`, `README.md`.

Las rutas protegidas se comprueban en el layout de cada grupo y en cada Server Action (no solo en el middleware/proxy).

## 4. Reglas de negocio: dónde se aplican

| Regla (SPEC §5) | `src/lib/domain` | Server Action | BD |
|---|---|---|---|
| RN-01 técnico/cliente válido | — | comprobación previa | FK + trigger de activo |
| RN-02 campos para completar | función pura | validación | CHECK |
| RN-03 fechas coherentes | función pura | validación | CHECK |
| RN-04 trazabilidad | — | inserta `activity_logs` | trigger → `work_order_history` |
| RN-05 permisos por rol | — | guard de rol | RLS |
| RN-06 borrado consistente | — | sin acciones de borrado | FK RESTRICT, sin DELETE en RLS |

## 5. Configuración y secretos

- Variables previstas: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (públicas por diseño, protegidas por RLS), `SUPABASE_SERVICE_ROLE_KEY` (solo servidor, solo si es imprescindible, p. ej. alta de usuarios por el admin).
- Valores en `.env.local` (ignorado por git) y en Vercel. En el repo, solo `.env.example` sin valores.
- La `service_role` nunca se importa en código cliente.

## 6. Identidad visual

Paleta exclusiva de FLOW (tokens en `src/app/globals.css` vía `@theme`):

| Token | Color | Código | Uso |
|---|---|---|---|
| `--color-ice` | Azul hielo | `#F4FAFF` | Fondo principal, superficies claras |
| `--color-mist` | Gris niebla | `#DEE7E7` | Fondos secundarios, separadores, elementos discretos |
| `--color-lavender` | Lavanda | `#B7ADCF` | Acento, destacados, estados de interacción |
| `--color-slate` | Azul pizarra | `#4F646F` | Navegación, botones principales, estructura |
| `--color-graphite` | Grafito | `#535657` | Texto principal, iconos |

Colores semánticos (éxito, error, advertencia) solo para estados, nunca como identidad.

Contraste (aprox., WCAG 2.1):
- Grafito sobre azul hielo ≈ 7:1 → apto para texto.
- Azul hielo sobre azul pizarra ≈ 5.9:1 → apto para texto de botón.
- Grafito sobre lavanda ≈ 3.5:1 → **solo texto grande o elementos no textuales**.
- Lavanda sobre azul hielo ≈ 2:1 → **no apto para texto**; usar en bordes, fondos de selección, indicadores.

Estética B2B: sobria, mucho espacio, jerarquía tipográfica clara, sin decoración superflua.

### 6.1 Lenguaje de diseño híbrido

Proporción orientativa (no rígida): **50 % minimalismo funcional · 30 % neomorfismo · 20 % glassmorphism**.
Principio: la estética refuerza el uso, no compite con él. Herramienta profesional, no colección de efectos.

| Estilo | Dónde | Cómo |
|---|---|---|
| **Minimalismo funcional** | Tablas, formularios, calendarios/planificación, listados, información densa | Superficies planas, filas fáciles de escanear, jerarquía tipográfica clara, espaciado consistente, estados y acciones identificables sin depender solo del color (icono/texto) |
| **Neomorfismo** | Tarjetas, paneles, botones secundarios, indicadores, controles (toggles, segmentados) | Sombras suaves y dobles (luz arriba-izquierda, sombra abajo-derecha), elevado o hundido, radio moderado; nunca sin borde/contraste suficiente para identificar el control |
| **Glassmorphism** | Modales, paneles flotantes, menús desplegables, navegación contextual, elementos superpuestos | Transparencia controlada, desenfoque moderado, borde fino sutil; opacidad suficiente para leer siempre |

**Ambiente**: fondo azul hielo con variaciones muy sutiles de luz y gradientes lavanda (baja opacidad, fijos, sin animación), para que el vidrio tenga algo sobre lo que destacar sin perjudicar la lectura. Sensación: espacio, ligereza, precisión, sofisticación tecnológica.

### 6.2 Tokens de efectos (derivados solo de la paleta)

| Token | Valor previsto |
|---|---|
| Radios | `--radius-sm` 8px (inputs, chips) · `--radius-md` 12px (botones, tarjetas) · `--radius-lg` 20px (paneles, modales) |
| Neo elevado | `6px 6px 14px rgb(79 100 111 / .16), -6px -6px 14px rgb(255 255 255 / .85)` |
| Neo hundido | `inset 3px 3px 7px rgb(79 100 111 / .14), inset -3px -3px 7px rgb(255 255 255 / .8)` |
| Vidrio | fondo `rgb(244 250 255 / .72)`, `backdrop-filter: blur(16px) saturate(140%)`, borde `1px rgb(255 255 255 / .6)`; sombra ligera `0 8px 32px rgb(79 100 111 / .12)` |
| Fondo de página | azul hielo + 2–3 gradientes radiales lavanda/niebla ≤ 25 % de opacidad |
| Espaciado | escala de 4px (4, 8, 12, 16, 24, 32, 48) |
| Transiciones | 150–200 ms `ease-out`, solo en color, sombra y opacidad |

Los valores exactos se fijan en `src/app/globals.css` (`@theme`) y se usan siempre mediante tokens/utilidades, nunca con valores sueltos.

### 6.3 Reglas de coherencia y accesibilidad

1. No acumular neomorfismo y vidrio en el mismo elemento sin necesidad.
2. Sin efectos decorativos que dificulten identificar acciones.
3. Contraste AA por encima de la estética; el texto sobre vidrio cumple AA con el fondo más desfavorable.
4. Consistencia: sombras, radios, transparencias, desenfoques y espaciados salen solo de los tokens de §6.2.
5. Todo elemento funcional tiene estados visibles: normal, hover, focus (anillo visible azul pizarra/lavanda, no solo sombra), active y disabled.
6. `prefers-reduced-motion`: sin transiciones ni animaciones no esenciales.
7. Sin soporte de `backdrop-filter` o con `prefers-reduced-transparency`: el vidrio pasa a superficie opaca (azul hielo).
8. Tablas, formularios e información operativa: minimalismo; nada de superficies decorativas.

## 7. Calidad y CI

- Scripts: `lint`, `typecheck` (`next typegen && tsc --noEmit`, para que los tipos de rutas existan también en un clon limpio), `test` (Vitest), `test:e2e` (Playwright), `build`.
- CI: `.github/workflows/ci.yml` ejecuta en cada PR y push a `main` lint, typecheck, build y Vitest, y después Playwright (chromium). Vercel: fase posterior.
- Control de versiones: flujo Issue → rama → Testing → PR → merge, Conventional Commits y protección de `main`, según `docs/GIT-WORKFLOW.md`.
