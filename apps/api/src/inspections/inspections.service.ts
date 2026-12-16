import { isDeepStrictEqual } from 'node:util';
import { Injectable } from '@nestjs/common';
import type {
  Inspection,
  InspectionContent,
  InspectionInput,
  InspectionQuery,
  InspectionSummary,
  Page,
} from '@obdeck/contracts';
import { desc, eq } from 'drizzle-orm';
import { ProblemException } from '../common/problem';
import { Database, violatedConstraint, type Transaction } from '../db/database';
import { customers, inspections, vehicles } from '../db/schema';

type Row = typeof inspections.$inferSelect;

function toInspection(row: Row): Inspection {
  const { workshopId: _, startedAt, updatedAt, ...fields } = row;
  return {
    ...fields,
    startedAt: startedAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

function hasContent(stored: Row, content: InspectionContent): boolean {
  return (
    stored.vehicleId === content.vehicleId &&
    stored.status === content.status &&
    stored.startedAt.getTime() === Date.parse(content.startedAt) &&
    stored.mileageKm === content.mileageKm &&
    stored.complaint === content.complaint &&
    stored.conclusion === content.conclusion &&
    isDeepStrictEqual(stored.measurements, content.measurements) &&
    isDeepStrictEqual(stored.diagnosis, content.diagnosis)
  );
}

@Injectable()
export class InspectionsService {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  list(
    workshopId: string,
    { vehicleId, limit, offset }: InspectionQuery,
  ): Promise<Page<InspectionSummary>> {
    const filter =
      vehicleId === undefined ? undefined : eq(inspections.vehicleId, vehicleId);
    return this.#database.forWorkshop(workshopId, async (tx) => {
      const rows = await tx
        .select({
          inspection: inspections,
          vehicle: {
            make: vehicles.make,
            model: vehicles.model,
            plate: vehicles.plate,
          },
          customerName: customers.name,
        })
        .from(inspections)
        .innerJoin(vehicles, eq(vehicles.id, inspections.vehicleId))
        .innerJoin(customers, eq(customers.id, vehicles.customerId))
        .where(filter)
        .orderBy(desc(inspections.startedAt), desc(inspections.id))
        .limit(limit)
        .offset(offset);
      return {
        items: rows.map(({ inspection: row, ...names }) => ({
          ...toInspection(row),
          ...names,
        })),
        total: await tx.$count(inspections, filter),
      };
    });
  }

  read(workshopId: string, id: string): Promise<Inspection> {
    return this.#database.forWorkshop(workshopId, async (tx) => {
      const [row] = await tx.select().from(inspections).where(eq(inspections.id, id));
      if (!row) throw new ProblemException('not_found');
      return toInspection(row);
    });
  }

  async remove(workshopId: string, id: string): Promise<void> {
    await this.#database.forWorkshop(workshopId, async (tx) => {
      const { rowCount } = await tx.delete(inspections).where(eq(inspections.id, id));
      if (!rowCount) throw new ProblemException('not_found');
    });
  }

  /**
   * Creates or changes an inspection. The browser may send the same request several times,
   * for example when the answer got lost, and may work on an outdated version.
   */
  async save(
    workshopId: string,
    id: string,
    { baseRevision, ...content }: InspectionInput,
  ): Promise<{ readonly created: boolean; readonly inspection: Inspection }> {
    const values = { ...content, startedAt: new Date(content.startedAt) };
    try {
      return await this.#database.forWorkshop(workshopId, async (tx) => {
        if (baseRevision === 0) {
          const [created] = await tx
            .insert(inspections)
            .values({ id, workshopId, revision: 1, ...values })
            .onConflictDoNothing()
            .returning();
          if (created) return { created: true, inspection: toInspection(created) };
        }
        const stored = await this.#lock(tx, id);
        if (hasContent(stored, content)) {
          return { created: false, inspection: toInspection(stored) };
        }
        if (stored.revision !== baseRevision) {
          throw new ProblemException('outdated_revision', {
            current: toInspection(stored),
          });
        }
        const [updated] = await tx
          .update(inspections)
          .set({ ...values, revision: baseRevision + 1, updatedAt: new Date() })
          .where(eq(inspections.id, id))
          .returning();
        return { created: false, inspection: toInspection(updated!) };
      });
    } catch (error) {
      if (violatedConstraint(error)?.type === 'reference') {
        throw new ProblemException('unknown_reference');
      }
      throw error;
    }
  }

  /** Simultaneous changes wait here, so the second one sees the new revision. */
  async #lock(tx: Transaction, id: string): Promise<Row> {
    const [row] = await tx
      .select()
      .from(inspections)
      .where(eq(inspections.id, id))
      .for('update');
    if (!row) throw new ProblemException('not_found');
    return row;
  }
}
