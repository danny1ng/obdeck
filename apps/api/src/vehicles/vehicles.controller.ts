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
  vehicleInput,
  vehicleQuery,
  type Page,
  type Vehicle,
  type VehicleInput,
  type VehicleQuery,
} from '@obdeck/contracts';
import { and, desc, eq } from 'drizzle-orm';
import type { Session } from '../auth/account.service';
import { CurrentSession } from '../auth/auth.guard';
import { ProblemException } from '../common/problem';
import { IdPipe, ZodPipe } from '../common/zod-pipe';
import { Database, violatedConstraint, type Transaction } from '../db/database';
import { vehicles } from '../db/schema';

function toVehicle(row: typeof vehicles.$inferSelect): Vehicle {
  const { id, customerId, vin, plate, make, model, year, createdAt } = row;
  return {
    id,
    customerId,
    vin,
    plate,
    make,
    model,
    year,
    createdAt: createdAt.toISOString(),
  };
}

const found = (row: typeof vehicles.$inferSelect | undefined): Vehicle => {
  if (!row) throw new ProblemException('not_found');
  return toVehicle(row);
};

@Controller('vehicles')
export class VehiclesController {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  @Get()
  list(
    @CurrentSession() { workshopId }: Session,
    @Query(new ZodPipe(vehicleQuery)) { customerId, vin, limit, offset }: VehicleQuery,
  ): Promise<Page<Vehicle>> {
    const filter = and(
      customerId === undefined ? undefined : eq(vehicles.customerId, customerId),
      vin === undefined ? undefined : eq(vehicles.vin, vin),
    );
    return this.#database.forWorkshop(workshopId, async (tx) => {
      const rows = await tx
        .select()
        .from(vehicles)
        .where(filter)
        .orderBy(desc(vehicles.createdAt), desc(vehicles.id))
        .limit(limit)
        .offset(offset);
      return { items: rows.map(toVehicle), total: await tx.$count(vehicles, filter) };
    });
  }

  @Post()
  create(
    @CurrentSession() { workshopId }: Session,
    @Body(new ZodPipe(vehicleInput)) input: VehicleInput,
  ): Promise<Vehicle> {
    return this.#save(workshopId, (tx) =>
      tx
        .insert(vehicles)
        .values({ workshopId, ...input })
        .returning(),
    );
  }

  @Get(':id')
  read(
    @CurrentSession() { workshopId }: Session,
    @Param('id', IdPipe) id: string,
  ): Promise<Vehicle> {
    return this.#database.forWorkshop(workshopId, async (tx) => {
      const [row] = await tx.select().from(vehicles).where(eq(vehicles.id, id));
      return found(row);
    });
  }

  @Put(':id')
  update(
    @CurrentSession() { workshopId }: Session,
    @Param('id', IdPipe) id: string,
    @Body(new ZodPipe(vehicleInput)) input: VehicleInput,
  ): Promise<Vehicle> {
    return this.#save(workshopId, (tx) =>
      tx.update(vehicles).set(input).where(eq(vehicles.id, id)).returning(),
    );
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentSession() { workshopId }: Session,
    @Param('id', IdPipe) id: string,
  ): Promise<void> {
    await this.#database.forWorkshop(workshopId, async (tx) => {
      const { rowCount } = await tx.delete(vehicles).where(eq(vehicles.id, id));
      if (!rowCount) throw new ProblemException('not_found');
    });
  }

  async #save(
    workshopId: string,
    write: (tx: Transaction) => Promise<(typeof vehicles.$inferSelect)[]>,
  ): Promise<Vehicle> {
    try {
      const [row] = await this.#database.forWorkshop(workshopId, write);
      return found(row);
    } catch (error) {
      const violation = violatedConstraint(error);
      if (violation?.name === 'vehicles_vin_unique')
        throw new ProblemException('vin_taken');
      if (violation?.type === 'reference')
        throw new ProblemException('unknown_reference');
      throw error;
    }
  }
}
