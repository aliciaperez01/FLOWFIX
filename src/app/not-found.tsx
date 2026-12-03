import { ErrorState } from "@/components/flow/error-state";

/*
 * 404 propio (ARCHITECTURE §8): rutas inexistentes y `notFound()`, también
 * cuando un recurso no es del usuario (no se revela que existe).
 */
export default function NotFound() {
  return (
    <ErrorState
      variant="not-found"
      title="Página no encontrada"
      description="La página que buscas no existe o no tienes acceso a ella."
      fullScreen
    />
  );
}
