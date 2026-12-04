// globalTeardown de Playwright. Ver tests/reset-local-db.ts.
import { resetLocalDb } from "../reset-local-db";

export default function globalTeardown(): void {
  resetLocalDb();
}
