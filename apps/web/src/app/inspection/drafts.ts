import { DOCUMENT, inject, Service } from '@angular/core';
import type { Inspection } from '@obdeck/contracts';
import { Api } from '../api/api';
import { Draft } from './draft';

/**
 * Open inspections. A draft with unsaved changes stays here after its page was left, so it
 * keeps trying and is still there when the user returns.
 */
@Service()
export class Drafts {
  readonly #api = inject(Api);
  readonly #drafts = new Map<string, Draft>();

  constructor() {
    inject(DOCUMENT).defaultView?.addEventListener('beforeunload', (event) => {
      if (this.hasUnsaved) event.preventDefault();
    });
  }

  get hasUnsaved(): boolean {
    return [...this.#drafts.values()].some((draft) => draft.status() !== 'saved');
  }

  /** Creates an inspection for a vehicle and returns its id. */
  async start(vehicleId: string): Promise<string> {
    const id = crypto.randomUUID();
    const inspection = await this.#api.saveInspection(id, {
      vehicleId,
      status: 'draft',
      startedAt: new Date().toISOString(),
      mileageKm: null,
      complaint: null,
      conclusion: null,
      measurements: [],
      diagnosis: null,
      baseRevision: 0,
    });
    this.#add(inspection);
    return id;
  }

  async open(id: string): Promise<Draft> {
    const known = this.#drafts.get(id);
    if (known) {
      known.flush();
      return known;
    }
    return this.#add(await this.#api.readInspection(id));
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
  }

  #add(inspection: Inspection): Draft {
    const draft = new Draft(inspection, (input) =>
      this.#api.saveInspection(inspection.id, input),
    );
    this.#drafts.set(inspection.id, draft);
    return draft;
  }
}
