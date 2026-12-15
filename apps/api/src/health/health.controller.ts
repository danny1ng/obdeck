import { Controller, Get, HttpCode, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { sql } from 'drizzle-orm';
import { Public } from '../auth/auth.guard';
import { Database } from '../db/database';

@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  /** Independent of the database: restarting the API would not bring it back. */
  @Get('live')
  @HttpCode(204)
  live(): void {}

  @Get('ready')
  @HttpCode(204)
  async ready(): Promise<void> {
    try {
      await this.#database.accounts.execute(sql`select 1`);
    } catch (cause) {
      throw new ServiceUnavailableException(undefined, { cause });
    }
  }
}
