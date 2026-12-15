import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** The folder sits next to `dist` after a build and next to `src` in tests. */
function migrationsFolder(): string {
  const candidates = ['../drizzle', '../../drizzle'];
  const found = candidates
    .map((path) => join(import.meta.dirname, path))
    .find((path) => existsSync(path));
  if (!found) throw new Error('Migrations folder not found');
  return found;
}

/** Needs the database owner. The role of the API may not change the schema. */
export async function migrateDatabase(ownerUrl: string): Promise<void> {
  const db = drizzle(ownerUrl);
  try {
    await migrate(db, { migrationsFolder: migrationsFolder() });
  } finally {
    await db.$client.end();
  }
}
