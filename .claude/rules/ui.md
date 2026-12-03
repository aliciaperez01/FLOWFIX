---
paths:
  - "src/**/*.tsx"
  - "src/**/*.css"
---

# Reglas de interfaz (FlowFix)

Fuente: `docs/ARCHITECTURE.md` §6. Referencia visual: `docs/design/vista-previa.html`. Antes de crear o cambiar UI:

- Componentes con **tokens semánticos** (`--bg`, `--surface`, `--panel`, `--text`, `--struct`, `--accent`…), nunca códigos de color: así funcionan los temas claro y oscuro. Ningún color definido en un solo tema.
- Sin valores sueltos de sombra, radio, blur, opacidad o espaciado: tokens de §6.2.
- Minimalismo en tablas, formularios y listados · neomorfismo en tarjetas del bento, paneles y controles · vidrio solo en modales, menús y elementos flotantes. Nunca neo + vidrio en el mismo elemento.
- Prioridad con la escala `--p-low` → `--p-urgent` (verde → rojo) y siempre con forma + texto; estados con su etiqueta e icono (§6.3). Urgentes: borde rojo alrededor de toda la orden y primero en las listas.
- Lavanda no sirve para texto pequeño.
- Estados visibles: normal, hover, focus (anillo visible), active, disabled.
- `prefers-reduced-motion`, `prefers-reduced-transparency` y falta de `backdrop-filter` respetados.
