import { Injectable, Logger } from '@nestjs/common';
import type { ReportLanguage } from '@obdeck/contracts';
import { sql } from 'drizzle-orm';
import { describeError } from '../common/describe-error';
import { Database } from '../db/database';
import { reports, workshops } from '../db/schema';
import { renderReportPdf } from './report-pdf';
import { ReportsService } from './reports.service';

/** A job left in `running` this long belonged to a worker that died; it is claimed again. */
export const STALE_JOB_MS = 5 * 60_000;

interface ClaimedJob {
  readonly workshopId: string;
  readonly inspectionId: string;
  readonly language: ReportLanguage;
}

export type JobOutcome = 'idle' | 'ready' | 'failed';

/** Takes queued reports one at a time, renders the PDF and stores it. */
@Injectable()
export class ReportRunner {
  readonly #logger = new Logger(ReportRunner.name);
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  /** Processes a single job, if there is one. Returns what happened. */
  async next(): Promise<JobOutcome> {
    const job = await this.#claim();
    if (!job) return 'idle';
    try {
      await this.#process(job);
      return 'ready';
    } catch (error) {
      const text = describeError(error).slice(0, 1_000);
      this.#logger.error(`Report of ${job.inspectionId} failed: ${text}`);
      await this.#database.forWorkshop(job.workshopId, (tx) =>
        tx
          .update(reports)
          .set({ status: 'failed', error: text, lockedAt: null, updatedAt: new Date() })
          .where(sql`${reports.inspectionId} = ${job.inspectionId}`),
      );
      return 'failed';
    }
  }

  /** Runs until the signal is aborted. Waits `pollMs` between empty checks. */
  async run(signal: AbortSignal, pollMs = 1_000): Promise<void> {
    while (!signal.aborted) {
      const outcome = await this.next().catch((error: unknown) => {
        this.#logger.error(describeError(error));
        return 'idle' as const;
      });
      if (outcome === 'idle') await sleep(pollMs, signal);
    }
  }

  async #claim(): Promise<ClaimedJob | undefined> {
    const owners = await this.#database.accounts
      .select({ id: workshops.id })
      .from(workshops)
      .orderBy(workshops.id);
    const staleBefore = new Date(Date.now() - STALE_JOB_MS);
    for (const { id: workshopId } of owners) {
      const job = await this.#database.forWorkshop(workshopId, async (tx) => {
        const [row] = await tx
          .select({
            inspectionId: reports.inspectionId,
            language: reports.language,
            status: reports.status,
            lockedAt: reports.lockedAt,
          })
          .from(reports)
          .where(
            sql`${reports.status} = 'queued' or (${reports.status} = 'running' and ${reports.lockedAt} < ${staleBefore})`,
          )
          .orderBy(reports.updatedAt)
          .limit(1)
          .for('update', { skipLocked: true });
        if (!row) return undefined;
        await tx
          .update(reports)
          .set({
            status: 'running',
            lockedAt: new Date(),
            attempts: sql`${reports.attempts} + 1`,
            updatedAt: new Date(),
          })
          .where(sql`${reports.inspectionId} = ${row.inspectionId}`);
        return { workshopId, inspectionId: row.inspectionId, language: row.language };
      });
      if (job) return job;
    }
    return undefined;
  }

  async #process(job: ClaimedJob): Promise<void> {
    const now = new Date();
    const built = await this.#database.forWorkshop(job.workshopId, async (tx) => {
      const result = await ReportsService.buildSnapshotFor(
        tx,
        job.workshopId,
        job.inspectionId,
        job.language,
        now,
      );
      if (!result) throw new Error('Inspection no longer exists');
      return result;
    });
    const pdf = await renderReportPdf(built.snapshot);
    await this.#database.forWorkshop(job.workshopId, (tx) =>
      tx
        .update(reports)
        .set({
          status: 'ready',
          revision: built.revision,
          snapshot: built.snapshot,
          pdf,
          error: null,
          lockedAt: null,
          updatedAt: new Date(),
        })
        .where(sql`${reports.inspectionId} = ${job.inspectionId}`),
    );
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done, { once: true });
  });
}
