import { z } from "zod";

/*
 * Punto único de entrada a Zod. `jitless` evita la sonda `new Function("")`
 * con la que Zod 4 comprueba si puede compilar parsers: con la CSP sin
 * 'unsafe-eval' el navegador la informa como violación aunque Zod capture
 * el error. Debe ejecutarse antes de crear cualquier esquema, por eso todos
 * los módulos importan `z` desde aquí y no desde "zod".
 */
z.config({ jitless: true });

export { z };
