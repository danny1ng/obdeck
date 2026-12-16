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
  newVehicleInput,
  vehicleInput,
  vehicleQuery,
  type NewVehicleInput,
  type Page,
  type Vehicle,
  type VehicleInput,
  type VehicleQuery,
} from '@obdeck/contracts';
import { and, count, desc, eq } from 'drizzle-orm';
import type { Session } from '../auth/account.service';
import { CurrentSession } from '../auth/auth.guard';
import { ProblemException } from '../common/problem';
import { everyWordMatches } from '../common/search';
import { IdPipe, ZodPipe } from '../common/zod-pipe';
import { Database, violatedConstraint, type Transaction } from '../db/database';
import { customers, vehicles } from '../db/schema';

const selectVehicles = (tx: Transaction) =>
  tx
    .select({ vehicle: vehicles, customerName: customers.name })
    .from(vehicles)
    .innerJoin(customers, eq(customers.id, vehicles.customerId));

type Row = Awaited<ReturnType<typeof selectVehicles>>[number];

function toVehicle({ vehicle, customerName }: Row): Vehicle {
  const { workshopId: _, createdAt, ...fields } = vehicle;
  return { ...fields, customerName, createdAt: createdAt.toISOString() };
}

async function readVehicle(tx: Transaction, id: string | undefined): Promise<Vehicle> {
  const [row] = id ? await selectVehicles(tx).where(eq(vehicles.id, id)) : [];
  if (!row) throw new ProblemException('not_found');
  return toVehicle(row);
}

@Controller('vehicles')
export class VehiclesController {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  @Get()
  list(
    @CurrentSession() { workshopId }: Session,
    @Query(new ZodPipe(vehicleQuery)) query: VehicleQuery,
  ): Promise<Page<Vehicle>> {
    const { customerId, vin, search = '', limit, offset } = query;
    const filter = and(
      customerId === undefined ? undefined : eq(vehicles.customerId, customerId),
      vin === undefined ? undefined : eq(vehicles.vin, vin),
      everyWordMatches(search, {
        texts: [vehicles.vin, vehicles.make, vehicles.model, customers.name],
        plate: vehicles.plate,
      }),
    );
    return this.#database.forWorkshop(workshopId, async (tx) => {
      const rows = await selectVehicles(tx)
        .where(filter)
        .orderBy(desc(vehicles.createdAt), desc(vehicles.id))
        .limit(limit)
        .offset(offset);
      const [counted] = await tx
        .select({ total: count() })
        .from(vehicles)
        .innerJoin(customers, eq(customers.id, vehicles.customerId))
        .where(filter);
      return { items: rows.map(toVehicle), total: counted!.total };
    });
  }

  @Post()
  create(
    @CurrentSession() { workshopId }: Session,
    @Body(new ZodPipe(newVehicleInput)) input: NewVehicleInput,
  ): Promise<Vehicle> {
    const { customer, customerId, ...vehicle } = input;
    return this.#save(workshopId, async (tx) => {
      const [owner] = customer
        ? await tx
            .insert(customers)
            .values({ workshopId, ...customer })
            .returning({ id: customers.id })
        : [{ id: customerId! }];
      const [created] = await tx
        .insert(vehicles)
        .values({ workshopId, customerId: owner!.id, ...vehicle })
        .returning({ id: vehicles.id });
      return created?.id;
    });
  }

  @Get(':id')
  read(
    @CurrentSession() { workshopId }: Session,
    @Param('id', IdPipe) id: string,
  ): Promise<Vehicle> {
    return this.#database.forWorkshop(workshopId, (tx) => readVehicle(tx, id));
  }

  @Put(':id')
  update(
    @CurrentSession() { workshopId }: Session,
    @Param('id', IdPipe) id: string,
    @Body(new ZodPipe(vehicleInput)) input: VehicleInput,
  ): Promise<Vehicle> {
    return this.#save(workshopId, async (tx) => {
      const [changed] = await tx
        .update(vehicles)
        .set(input)
        .where(eq(vehicles.id, id))
        .returning({ id: vehicles.id });
      return changed?.id;
    });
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
    /** Resolves with the id of the written vehicle. */
    write: (tx: Transaction) => Promise<string | undefined>,
  ): Promise<Vehicle> {
    try {
      return await this.#database.forWorkshop(workshopId, async (tx) =>
        readVehicle(tx, await write(tx)),
      );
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
