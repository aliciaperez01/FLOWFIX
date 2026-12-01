/*
 * Tema claro/oscuro (§6.4). Sin dependencias: el valor elegido se guarda en
 * localStorage["flow-theme"] y se aplica como data-theme en <html>.
 * Sin elección guardada, manda prefers-color-scheme (CSS en globals.css).
 */

export const THEME_STORAGE_KEY = "flow-theme";

export type Theme = "light" | "dark";

/*
 * Script inline para <head>: aplica la elección guardada antes del primer
 * pintado. Si no hay nada guardado no toca nada y sigue al sistema.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
