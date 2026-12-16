// Issue #99 · Vacía rate_limits en Supabase local (todo llega desde 127.0.0.1; ARCHITECTURE §5.2).
// Se usa en el globalSetup y en el beforeAll de los specs que consumen contadores
// (login fallido, altas de usuarios y fotos).
import { clearRateLimits } from "../clear-rate-limits";
import { localEnv } from "../integration/helpers";

export async function resetRateLimits(): Promise<void> {
  const { url, serviceKey } = localEnv();
  await clearRateLimits(url, serviceKey);
}

export default resetRateLimits;
