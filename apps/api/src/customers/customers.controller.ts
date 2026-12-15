import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  customerInput,
  customerQuery,
  type Customer,
  type CustomerInput,
  type CustomerQuery,
  type Page,
} from '@obdeck/contracts';
import { asc, eq, ilike, or } from 'drizzle-orm';
import type { Session } from '../auth/account.service';
import { CurrentSession } from '../auth/auth.guard';
import { ProblemException } from '../common/problem';
import { IdPipe, ZodPipe } from '../common/zod-pipe';
import { Database } from '../db/database';
import { customers } from '../db/schema';

function toCustomer(row: typeof customers.$inferSelect): Customer {
  const { id, name, phone, email, note, createdAt } = row;
  return { id, name, phone, email, note, createdAt: createdAt.toISOString() };
}

const found = (row: typeof customers.$inferSelect | undefined): Customer => {
  if (!row) throw new ProblemException('not_found');
  return toCustomer(row);
};

@Controller('customers')
export class CustomersController {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  @Get()
  list(
    @CurrentSession() { workshopId }: Session,
    @Query(new ZodPipe(customerQuery)) { search, limit, offset }: CustomerQuery,
  ): Promise<Page<Customer>> {
    const pattern = `%${(search ?? '').replace(/[\\%_]/g, '\\$&')}%`;
    const filter = search
      ? or(
          ilike(customers.name, pattern),
          ilike(customers.phone, pattern),
          ilike(customers.email, pattern),
        )
      : undefined;
    return this.#database.forWorkshop(workshopId, async (tx) => {
      const rows = await tx
        .select()
        .from(customers)
        .where(filter)
        .orderBy(asc(customers.name), asc(customers.id))
        .limit(limit)
        .offset(offset);
      return { items: rows.map(toCustomer), total: await tx.$count(customers, filter) };
    });
  }

  @Post()
  create(
    @CurrentSession() { workshopId }: Session,
    @Body(new ZodPipe(customerInput)) input: CustomerInput,
  ): Promise<Customer> {
    return this.#database.forWorkshop(workshopId, async (tx) => {
      const [row] = await tx
        .insert(customers)
        .values({ workshopId, ...input })
        .returning();
      return found(row);
    });
  }

  @Get(':id')
  read(
    @CurrentSession() { workshopId }: Session,
    @Param('id', IdPipe) id: string,
  ): Promise<Customer> {
    return this.#database.forWorkshop(workshopId, async (tx) => {
      const [row] = await tx.select().from(customers).where(eq(customers.id, id));
      return found(row);
    });
  }

  @Put(':id')
  update(
    @CurrentSession() { workshopId }: Session,
    @Param('id', IdPipe) id: string,
    @Body(new ZodPipe(customerInput)) input: CustomerInput,
  ): Promise<Customer> {
    return this.#database.forWorkshop(workshopId, async (tx) => {
      const [row] = await tx
        .update(customers)
        .set(input)
        .where(eq(customers.id, id))
        .returning();
      return found(row);
    });
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentSession() { workshopId }: Session,
    @Param('id', IdPipe) id: string,
  ): Promise<void> {
    await this.#database.forWorkshop(workshopId, async (tx) => {
      const { rowCount } = await tx.delete(customers).where(eq(customers.id, id));
      if (!rowCount) throw new ProblemException('not_found');
    });
  }
}
