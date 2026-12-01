---
paths:
  - "src/**/*.tsx"
  - "src/**/*.css"
---

# Reglas de interfaz (FLOW)

Fuente: `docs/ARCHITECTURE.md` §6. Antes de crear o cambiar UI:

- Solo la paleta de FLOW (`#F4FAFF`, `#DEE7E7`, `#B7ADCF`, `#4F646F`, `#535657`) vía tokens de `src/app/globals.css`. Colores semánticos solo para estados.
- Sin valores sueltos de sombra, radio, blur, opacidad o espaciado: usar los tokens de §6.2.
- Minimalismo en tablas, formularios, listados y planificación · neomorfismo en tarjetas, paneles, controles · vidrio solo en modales, menús y elementos flotantes. Nunca neo + vidrio en el mismo elemento.
- Lavanda no sirve para texto pequeño (contraste < AA).
- Estados visibles: normal, hover, focus (anillo visible), active, disabled.
- `prefers-reduced-motion` y `prefers-reduced-transparency` / sin `backdrop-filter` respetados.
- Estados y acciones identificables sin depender solo del color.
