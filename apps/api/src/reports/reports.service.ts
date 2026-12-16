import { Inject, Injectable } from '@nestjs/common';
import type {
  Inspection,
  ReportLanguage,
  ReportState,
  ShareLink,
} from '@obdeck/contracts';
import { and, eq, gt, sql } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import { ProblemException } from '../common/problem';
import { CONFIG, type Config } from '../config';
import { Database } from '../db/database';
import { customers, inspections, reportShares, reports, vehicles } from '../db/schema';
import type { ReportSnapshot } from './report-model';
import { buildSnapshot } from './report-snapshot';

/** A token is random, so a fast hash is enough, as for sessions. */
export const hashReportToken = (token: string) =>
  createHash('sha256').update(token).digest('base64url');

export interface SharedReport {
  readonly snapshot: ReportSnapshot;
  readonly pdf: Buffer;
  readonly revision: number;
}

@Injectable()
export class ReportsService {
  readonly #database: Database;
  readonly #config: Config;

  constructor(database: Database, @Inject(CONFIG) config: Config) {
    this.#database = database;
    this.#config = config;
  }

  /** Builds the state from rows read inside one workshop transaction. */
  static stateOf(
    inspection: Pick<Inspection, 'id' | 'revision'>,
    row: typeof reports.$inferSelect | undefined,
    share: { readonly expiresAt: Date } | undefined,
  ): ReportState {
    const status =
      row === undefined
        ? 'none'
        : row.status === 'ready' && row.revision !== inspection.revision
          ? 'outdated'
          : row.status;
    return {
      status,
      language: row?.language ?? null,
      updatedAt: row?.updatedAt.toISOString() ?? null,
      share: share ? { expiresAt: share.expiresAt.toISOString() } : null,
    };
  }

  async state(workshopId: string, inspectionId: string): Promise<ReportState> {
    return this.#database.forWorkshop(workshopId, async (tx) => {
      const [inspection] = await tx
        .select()
        .from(inspections)
        .where(eq(inspections.id, inspectionId));
      if (!inspection) throw new ProblemException('not_found');
      const [row] = await tx
        .select()
        .from(reports)
        .where(eq(reports.inspectionId, inspectionId));
      const [share] = await tx
        .select({ expiresAt: reportShares.expiresAt })
        .from(reportShares)
        .where(
          and(
            eq(reportShares.inspectionId, inspectionId),
            gt(reportShares.expiresAt, new Date()),
          ),
        )
        .limit(1);
      return ReportsService.stateOf(inspection, row, share);
    });
  }

  /** Puts the inspection into the queue. An older finished report stays until replaced. */
  async enqueue(
    workshopId: string,
    inspectionId: string,
    language: ReportLanguage,
  ): Promise<ReportState> {
    const now = new Date();
    return this.#database.forWorkshop(workshopId, async (tx) => {
      const [inspection] = await tx
        .select()
        .from(inspections)
        .where(eq(inspections.id, inspectionId));
      if (!inspection) throw new ProblemException('not_found');
      await tx
        .insert(reports)
        .values({ workshopId, inspectionId, language, status: 'queued', updatedAt: now })
        .onConflictDoUpdate({
          target: [reports.workshopId, reports.inspectionId],
          set: {
            language,
            status: 'queued',
            error: null,
            attempts: 0,
            lockedAt: null,
            updatedAt: now,
          },
        });
      const [row] = await tx
        .select()
        .from(reports)
        .where(eq(reports.inspectionId, inspectionId));
      const [share] = await tx
        .select({ expiresAt: reportShares.expiresAt })
        .from(reportShares)
        .where(
          and(
            eq(reportShares.inspectionId, inspectionId),
            gt(reportShares.expiresAt, new Date()),
          ),
        )
        .limit(1);
      return ReportsService.stateOf(inspection, row, share);
    });
  }

  async pdf(workshopId: string, inspectionId: string): Promise<Buffer> {
    const row = await this.#database.forWorkshop(workshopId, async (tx) => {
      const [inspection] = await tx
        .select()
        .from(inspections)
        .where(eq(inspections.id, inspectionId));
      if (!inspection) throw new ProblemException('not_found');
      const [stored] = await tx
        .select()
        .from(reports)
        .where(eq(reports.inspectionId, inspectionId));
      if (
        !stored ||
        stored.status !== 'ready' ||
        stored.revision !== inspection.revision ||
        !stored.pdf
      ) {
        throw new ProblemException('not_ready');
      }
      return stored;
    });
    return row.pdf!;
  }

  async share(
    workshopId: string,
    inspectionId: string,
    days: 7 | 30 | 365,
  ): Promise<ShareLink> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + days * 24 * 3_600_000);
    await this.#database.forWorkshop(workshopId, async (tx) => {
      const [report] = await tx
        .select()
        .from(reports)
        .where(eq(reports.inspectionId, inspectionId));
      if (!report || !report.snapshot || !report.pdf) {
        const [inspection] = await tx
          .select({ id: inspections.id })
          .from(inspections)
          .where(eq(inspections.id, inspectionId));
        if (!inspection) throw new ProblemException('not_found');
        throw new ProblemException('not_ready');
      }
      // One active link per report: a new one replaces the old one.
      await tx.delete(reportShares).where(eq(reportShares.inspectionId, inspectionId));
      await tx.insert(reportShares).values({
        tokenHash: hashReportToken(token),
        workshopId,
        inspectionId,
        expiresAt,
      });
    });
    return {
      url: `${this.#config.webOrigin}/api/reports/${token}`,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async revokeShare(workshopId: string, inspectionId: string): Promise<void> {
    await this.#database.forWorkshop(workshopId, async (tx) => {
      const [inspection] = await tx
        .select({ id: inspections.id })
        .from(inspections)
        .where(eq(inspections.id, inspectionId));
      if (!inspection) throw new ProblemException('not_found');
      await tx.delete(reportShares).where(eq(reportShares.inspectionId, inspectionId));
    });
  }

  /** Public lookup: by token, then inside the workshop that owns the report. */
  async shared(token: string): Promise<SharedReport> {
    const [share] = await this.#database.accounts
      .select()
      .from(reportShares)
      .where(eq(reportShares.tokenHash, hashReportToken(token)));
    if (!share || share.expiresAt <= new Date()) throw new ProblemException('not_found');
    const report = await this.#database.forWorkshop(share.workshopId, async (tx) => {
      const [row] = await tx
        .select()
        .from(reports)
        .where(eq(reports.inspectionId, share.inspectionId));
      return row;
    });
    if (!report || !report.snapshot || !report.pdf || !report.revision) {
      throw new ProblemException('not_found');
    }
    return { snapshot: report.snapshot, pdf: report.pdf, revision: report.revision };
  }

  /** Builds the snapshot for an inspection. Used by the worker inside its transaction. */
  static async buildSnapshotFor(
    tx: Parameters<Parameters<Database['forWorkshop']>[1]>[0],
    workshopId: string,
    inspectionId: string,
    language: ReportLanguage,
    builtAt: Date,
  ): Promise<{ snapshot: ReportSnapshot; revision: number } | undefined> {
    const [row] = await tx
      .select({
        inspection: inspections,
        vehicle: vehicles,
        customerName: customers.name,
        workshopName: sql<string>`(select name from workshops where id = ${workshopId})`,
      })
      .from(inspections)
      .innerJoin(vehicles, eq(vehicles.id, inspections.vehicleId))
      .innerJoin(customers, eq(customers.id, vehicles.customerId))
      .where(eq(inspections.id, inspectionId));
    if (!row) return undefined;
    const { inspection, vehicle, customerName, workshopName } = row;
    const formatted: Inspection = {
      id: inspection.id,
      vehicleId: inspection.vehicleId,
      status: inspection.status,
      startedAt: inspection.startedAt.toISOString(),
      mileageKm: inspection.mileageKm,
      complaint: inspection.complaint,
      conclusion: inspection.conclusion,
      measurements: inspection.measurements,
      diagnosis: inspection.diagnosis,
      revision: inspection.revision,
      updatedAt: inspection.updatedAt.toISOString(),
    };
    return {
      revision: inspection.revision,
      snapshot: buildSnapshot({
        language,
        workshop: workshopName,
        inspection: formatted,
        vehicle,
        customerName,
        builtAt: builtAt.toISOString(),
      }),
    };
  }
}
