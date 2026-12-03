import type { Instrumentation } from "next";

import { logServerError } from "@/lib/errors/log";

/*
 * Errores no capturados del servidor (render, Server Actions, Route Handlers,
 * proxy). Se registra la ruta como plantilla (`routePath`), no la URL real:
 * la query string puede llevar búsquedas con datos personales.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  logServerError(`${context.routeType} ${context.routePath}`, error, {
    method: request.method,
    renderSource: "renderSource" in context ? context.renderSource : undefined,
  });
};
