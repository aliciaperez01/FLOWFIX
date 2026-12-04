// Issue #39 · Las órdenes, el historial y la actividad no se pueden borrar (RN-06, FK RESTRICT),
// así que al terminar una batería en local se restaura la BD al seed con `supabase db reset`.
// Se omite en CI (BD efímera), contra otro servidor (PLAYWRIGHT_BASE_URL) o con FLOW_KEEP_TEST_DATA=1
// (para inspeccionar los datos que deja una ejecución). Borra también cualquier dato creado a mano.
import { execSync } from "node:child_process";

export function resetLocalDb(): void {
  if (process.env.CI || process.env.PLAYWRIGHT_BASE_URL || process.env.FLOW_KEEP_TEST_DATA === "1") return;
  console.log("\n[tests] Restaurando la BD local al seed (supabase db reset)…");
  execSync("npx supabase db reset", { stdio: ["ignore", "ignore", "inherit"] });
}
