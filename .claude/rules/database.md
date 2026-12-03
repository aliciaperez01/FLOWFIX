---
paths:
  - "supabase/**"
  - "src/lib/supabase/**"
---

# Reglas de base de datos (FlowFix)

Fuente: `docs/DATABASE.md` y reglas RN-01…RN-06 de `docs/SPEC.md` §5.

- Una migración nueva por cambio en `supabase/migrations/`; nunca editar una ya aplicada.
- RLS activado en todas las tablas; el rol sale de `profiles`, nunca del cliente.
- FK con `ON DELETE RESTRICT`; sin borrado físico (bajas lógicas y cancelación).
- `work_order_history` y `activity_logs` solo admiten inserción.
- Datos de ejemplo solo en `supabase/seed.sql`, nunca en producción.
- La `service_role` solo en servidor; nunca en código cliente ni en el repositorio.
