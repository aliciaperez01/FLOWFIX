// globalSetup de Vitest (integración): solo actúa al terminar. Ver tests/reset-local-db.ts.
import { resetLocalDb } from "../reset-local-db";

export function teardown(): void {
  resetLocalDb();
}
