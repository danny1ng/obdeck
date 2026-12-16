import { DOCUMENT, inject, Service } from '@angular/core';
import type { Inspection, InspectionContent } from '@obdeck/contracts';
import { Api } from '../api/api';
import { ApiError } from '../api/api-error';
import { LocalDrafts, type StoredDraft } from '../offline/local-drafts';
import { isOfflineStatus } from '../offline/offline-cache';
import { Draft } from './draft';

const nowIso = () => new Date().toISOString();
const contentOf = (inspection: Inspection): InspectionContent => {
  const { id: _id, revision: _revision, updatedAt: _updatedAt, ...content } = inspection;
  return content;
};
const isOffline = (error: unknown) =>
  error instanceof ApiError && isOfflineStatus(error.status);

/**
 * Open inspections. A draft with unsaved changes stays here after its page was left, and in
 * IndexedDB, so it is still there after a closed tab and tries again once the network is back.
 */
@Service()
export class Drafts {
  readonly #api = inject(Api);
  readonly #local = inject(LocalDrafts);
  readonly #drafts = new Map<string, Draft>();

  constructor() {
    const view = inject(DOCUMENT).defaultView;
    view?.addEventListener('beforeunload', (event) => {
      if (this.hasUnsaved) event.preventDefault();
    });
    // The browser tells us when the connection is back; Draft keeps retrying in between.
    view?.addEventListener('online', () => this.#retryAll());
  }

  get hasUnsaved(): boolean {
    return [...this.#drafts.values()].some((draft) => draft.status() !== 'saved');
  }

  /** Creates an inspection for a vehicle and returns its id. Works offline too. */
  async start(vehicleId: string): Promise<string> {
    const id = crypto.randomUUID();
    const content: InspectionContent = {
      vehicleId,
      status: 'draft',
      startedAt: nowIso(),
      mileageKm: null,
      complaint: null,
      conclusion: null,
      measurements: [],
      diagnosis: null,
    };
    try {
      const inspection = await this.#api.saveInspection(id, {
        ...content,
        baseRevision: 0,
      });
      const stored = this.#toStored(inspection, false);
      await this.#local.put(stored);
      return id;
    } catch (error) {
      if (!isOffline(error)) throw error;
      const stored: StoredDraft = {
        id,
        content,
        revision: 0,
        dirty: true,
        updatedAt: nowIso(),
      };
      await this.#local.put(stored);
      return id;
    }
  }

  async open(id: string): Promise<Draft> {
    const known = this.#drafts.get(id);
    if (known) {
      known.flush();
      return known;
    }
    const stored = await this.#local.get(id);
    if (stored?.dirty) return this.#restore(stored);
    try {
      const inspection = await this.#api.readInspection(id);
      const fresh = this.#toStored(inspection, false);
      await this.#local.put(fresh);
      return this.#restore(fresh);
    } catch (error) {
      if (isOffline(error) && stored) return this.#restore(stored);
      throw error;
    }
  }

  /** Ends editing. What is not saved yet is saved now. */
  close(id: string): void {
    const draft = this.#drafts.get(id);
    if (draft?.status() === 'saved') this.#drafts.delete(id);
    else draft?.flush();
  }

  clear(): void {
    for (const draft of this.#drafts.values()) draft.dispose();
    this.#drafts.clear();
    void this.#local.clear();
  }

  #retryAll(): void {
    for (const draft of this.#drafts.values()) {
      const status = draft.status();
      if (status !== 'saved' && status !== 'conflict') draft.flush();
    }
  }

  #toStored(inspection: Inspection, dirty: boolean): StoredDraft {
    return {
      id: inspection.id,
      content: contentOf(inspection),
      revision: inspection.revision,
      dirty,
      updatedAt: inspection.updatedAt,
    };
  }

  #restore(stored: StoredDraft): Draft {
    const known = this.#drafts.get(stored.id);
    if (known) return known;
    const inspection: Inspection = {
      ...stored.content,
      id: stored.id,
      revision: stored.revision,
      updatedAt: stored.updatedAt,
    };
    const draft = new Draft(
      inspection,
      async (input) => {
        const { baseRevision, ...content } = input;
        await this.#local.put({
          id: stored.id,
          content,
          revision: baseRevision,
          dirty: true,
          updatedAt: nowIso(),
        });
        const saved = await this.#api.saveInspection(stored.id, input);
        await this.#local.put(this.#toStored(saved, false));
        return saved;
      },
      {
        onChange: (content, baseRevision, dirty) => {
          void this.#local.put({
            id: stored.id,
            content,
            revision: baseRevision,
            dirty,
            updatedAt: nowIso(),
          });
        },
      },
      stored.dirty,
    );
    this.#drafts.set(stored.id, draft);
    if (stored.dirty) draft.flush();
    return draft;
  }
}
