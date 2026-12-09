import { ErrorState } from "@/components/flow/error-state";

/*
 * `notFound()` en el área de administración (ARCHITECTURE §8): se pinta dentro
 * del área de contenido del menú, sin un segundo <main id="contenido">.
 * Las rutas inexistentes siguen usando el 404 raíz (pantalla completa).
 */
export default function AdminNotFound() {
  return (
    <ErrorState
      variant="not-found"
      title="Página no encontrada"
      description="La página que buscas no existe o no tienes acceso a ella."
      homeHref="/dashboard"
      homeLabel="Ir al panel"
    />
  );
}
