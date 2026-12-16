import { PostgreSqlContainer } from '@testcontainers/postgresql';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { migrateDatabase } from '../src/db/migrate';

declare module 'vitest' {
  interface ProvidedContext {
    ownerUrl: string;
    appUrl: string;
  }
}

/** One database for all test files. Each test works in its own workshop. */
export default async function setup(project: TestProject) {
  // CloudNativePG creates databases with the C locale, which knows no umlauts.
  const container = await new PostgreSqlContainer('postgres:18-alpine')
    .withEnvironment({ POSTGRES_INITDB_ARGS: '--locale=C --encoding=UTF8' })
    .start();
  const ownerUrl = container.getConnectionUri();

  const client = new pg.Client(ownerUrl);
  await client.connect();
  await client.query(`CREATE ROLE obdeck_app LOGIN PASSWORD 'obdeck_app'`);
  // Managed databases allow only the owner to connect. Tests must not depend on more.
  await client.query(`REVOKE CONNECT ON DATABASE ${client.database} FROM PUBLIC`);
  await client.end();
  await migrateDatabase(ownerUrl);

  const appUrl = new URL(ownerUrl);
  appUrl.username = 'obdeck_app';
  appUrl.password = 'obdeck_app';
  project.provide('ownerUrl', ownerUrl);
  project.provide('appUrl', appUrl.href);
  return async () => {
    await container.stop();
  };
}
