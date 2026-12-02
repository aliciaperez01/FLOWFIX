/*
 * Estilo de los controles nativos (select, textarea) igual que <Input>: borde
 * --line-strong, foco pizarra con anillo lavanda. Nativos para que el valor
 * viaje en el formulario y funcionen con teclado y lector de pantalla.
 */
export const NATIVE_FIELD_CLASS =
  "w-full min-w-0 rounded-sm border border-input bg-panel px-2.5 text-sm text-text-strong transition-[border-color,box-shadow] outline-none hover:border-struct focus-visible:border-struct focus-visible:ring-3 focus-visible:ring-accent/55 aria-invalid:border-p-urgent";

export const SELECT_CLASS = `h-9 ${NATIVE_FIELD_CLASS}`;
export const TEXTAREA_CLASS = `min-h-20 py-2 ${NATIVE_FIELD_CLASS} placeholder:text-muted-foreground`;
