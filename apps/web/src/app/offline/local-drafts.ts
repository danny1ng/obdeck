import { Service } from '@angular/core';
import type { InspectionContent } from '@obdeck/contracts';

export interface StoredDraft {
  readonly id: string;
  readonly content: InspectionContent;
  readonly revision: number;
  /** The server does not have this content yet. */
  readonly dirty: boolean;
  readonly updatedAt: string;
}

const DB_NAME = 'obdeck';
const STORE = 'drafts';

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Drafts kept in the browser, so they survive a closed tab and a lost connection.
 * Without IndexedDB (private mode, tests) an in-memory map takes its place.
 */
@Service()
export class LocalDrafts {
  readonly #memory = new Map<string, StoredDraft>();
  #db: Promise<IDBDatabase | undefined> | undefined;

  #open(): Promise<IDBDatabase | undefined> {
    this.#db ??= new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(undefined);
        return;
      }
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE, { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(undefined);
    });
    return this.#db;
  }

  async #run<T>(work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
    const db = await this.#open();
    if (!db) return undefined;
    return done(work(db.transaction(STORE, 'readwrite').objectStore(STORE)));
  }

  async get(id: string): Promise<StoredDraft | undefined> {
    const db = await this.#open();
    if (!db) return this.#memory.get(id);
    try {
      const request = db.transaction(STORE).objectStore(STORE).get(id);
      return (await done(request)) as StoredDraft | undefined;
    } catch {
      return this.#memory.get(id);
    }
  }

  async put(record: StoredDraft): Promise<void> {
    this.#memory.set(record.id, record);
    try {
      await this.#run((store) => store.put(record));
    } catch {
      // The memory copy still keeps the draft for this session.
    }
  }

  async delete(id: string): Promise<void> {
    this.#memory.delete(id);
    try {
      await this.#run((store) => store.delete(id));
    } catch {
      // Ignored: the next clear removes leftovers.
    }
  }

  async clear(): Promise<void> {
    this.#memory.clear();
    try {
      await this.#run((store) => store.clear());
    } catch {
      // Ignored.
    }
  }
}
