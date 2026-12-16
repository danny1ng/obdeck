import { signal } from '@angular/core';
import type { Inspection, InspectionContent, InspectionInput } from '@obdeck/contracts';
import { ApiError } from '../api/api-error';

const SAVE_DELAY_MS = 1_000;
const RETRY_DELAY_MS = 5_000;

export type DraftStatus =
  'saved' | 'unsaved' | 'saving' | 'retrying' | 'conflict' | 'signedOut' | 'refused';

const contentOf = (inspection: Inspection): InspectionContent => {
  const { id: _id, revision: _revision, updatedAt: _updatedAt, ...content } = inspection;
  return content;
};

export interface DraftHooks {
  /** Called whenever the local copy changes, so it can be stored before the network answers. */
  readonly onChange?: (
    content: InspectionContent,
    baseRevision: number,
    dirty: boolean,
  ) => void;
}

/** An inspection that is being edited and saves itself. */
export class Draft {
  readonly #content;
  readonly #status = signal<DraftStatus>('saved');
  readonly #theirs = signal<Inspection | undefined>(undefined);
  readonly #save: (input: InspectionInput) => Promise<Inspection>;
  readonly #hooks: DraftHooks;
  #revision: number;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #sending = false;

  readonly content;
  readonly status = this.#status.asReadonly();
  /** After a conflict: the version that someone else saved. */
  readonly theirs = this.#theirs.asReadonly();

  constructor(
    inspection: Inspection,
    save: (input: InspectionInput) => Promise<Inspection>,
    hooks: DraftHooks = {},
    /** Local changes that the server does not have yet, for example after a reload. */
    dirty = false,
  ) {
    this.#content = signal(contentOf(inspection));
    this.content = this.#content.asReadonly();
    this.#revision = inspection.revision;
    this.#save = save;
    this.#hooks = hooks;
    if (dirty) this.#status.set('unsaved');
  }

  change(changes: Partial<InspectionContent>): void {
    this.#content.update((content) => ({ ...content, ...changes }));
    this.#hooks.onChange?.(this.#content(), this.#revision, true);
    if (this.#status() === 'conflict') return;
    if (!this.#sending) this.#status.set('unsaved');
    this.#schedule(SAVE_DELAY_MS);
  }

  /** Saves now instead of waiting, if there is something to save. */
  flush(): void {
    if (this.#status() === 'saved' || this.#status() === 'conflict') return;
    void this.#send();
  }

  keepMine(): void {
    const theirs = this.#theirs();
    if (!theirs) return;
    this.#theirs.set(undefined);
    this.#revision = theirs.revision;
    void this.#send();
  }

  takeTheirs(): void {
    const theirs = this.#theirs();
    if (!theirs) return;
    this.#theirs.set(undefined);
    this.#revision = theirs.revision;
    this.#content.set(contentOf(theirs));
    this.#status.set('saved');
    this.#hooks.onChange?.(this.#content(), this.#revision, false);
  }

  /** Stops saving, for a draft that is thrown away. */
  dispose(): void {
    clearTimeout(this.#timer);
  }

  #schedule(delay: number): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.#send(), delay);
  }

  async #send(): Promise<void> {
    clearTimeout(this.#timer);
    // The running request looks for newer changes when it is done.
    if (this.#sending) return;
    this.#sending = true;
    this.#status.set('saving');
    const content = this.#content();
    try {
      const { revision } = await this.#save({ ...content, baseRevision: this.#revision });
      this.#sending = false;
      this.#revision = revision;
      if (this.#content() === content) this.#status.set('saved');
      else void this.#send();
    } catch (error) {
      this.#sending = false;
      clearTimeout(this.#timer);
      this.#handle(error);
    }
  }

  #handle(error: unknown): void {
    if (!(error instanceof ApiError)) {
      this.#status.set('refused');
      throw error;
    }
    if (error.problem?.current) {
      this.#theirs.set(error.problem.current);
      this.#status.set('conflict');
    } else if (error.status === 401) {
      this.#status.set('signedOut');
    } else if (error.isTemporary) {
      this.#status.set('retrying');
      this.#schedule(RETRY_DELAY_MS);
    } else {
      this.#status.set('refused');
    }
  }
}
