// setupFiles de integración: vacía rate_limits antes de cada fichero (Issue #99).
import { beforeAll } from "vitest";

import { clearRateLimits } from "../clear-rate-limits";
import { localEnv } from "./helpers";

beforeAll(async () => {
  const { url, serviceKey } = localEnv();
  await clearRateLimits(url, serviceKey);
});
