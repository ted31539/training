import { resetDb } from '../../scripts/lib/reset-db.ts';
import { E2E_NOW } from '../../scripts/seed/constants.ts';
import { seed } from '../../scripts/seed/index.ts';

export async function resetAndSeed(): Promise<void> {
  const url = process.env.DATABASE_URL_E2E!;
  await resetDb(url);
  await seed(url, new Date(E2E_NOW));
}
