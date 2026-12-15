import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { CONFIG, type Config } from '../config';

export type Transaction = Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];

@Injectable()
export class Database implements OnApplicationShutdown {
  readonly #pool: pg.Pool;

  /**
   * Access without a workshop, for accounts and sessions. Tables of a workshop appear
   * empty here, see `isolateWorkshop` in schema.ts.
   */
  readonly accounts: NodePgDatabase;

  constructor(@Inject(CONFIG) config: Config) {
    this.#pool = new pg.Pool({
      connectionString: config.databaseUrl,
      connectionTimeoutMillis: 5_000,
    });
    // A lost idle connection must not end the process; the pool replaces it.
    this.#pool.on('error', (error) => new Logger(Database.name).error(error));
    this.accounts = drizzle(this.#pool, { casing: 'snake_case' });
  }

  /** Runs a transaction that sees only the records of one workshop. */
  forWorkshop<Result>(
    workshopId: string,
    work: (tx: Transaction) => Promise<Result>,
  ): Promise<Result> {
    return this.accounts.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.workshop_id', ${workshopId}, true)`);
      return work(tx);
    });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.#pool.end();
  }
}

/** Name of the violated constraint, if a query failed because of one. */
export function violatedConstraint(
  error: unknown,
): { readonly type: 'unique' | 'reference'; readonly name: string } | undefined {
  const cause = error instanceof Error ? (error.cause ?? error) : undefined;
  if (!(cause instanceof pg.DatabaseError)) return undefined;
  const name = cause.constraint ?? '';
  if (cause.code === '23505') return { type: 'unique', name };
  if (cause.code === '23503') return { type: 'reference', name };
  return undefined;
}
