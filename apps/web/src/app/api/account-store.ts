import { computed, inject, Service, signal } from '@angular/core';
import type { Account, LoginInput } from '@obdeck/contracts';
import { Drafts } from '../inspection/drafts';
import { Api } from './api';
import { ApiError } from './api-error';
import { SessionEnd } from './session-end';

type State =
  | { readonly status: 'loading' | 'signedOut' | 'unreachable' }
  | { readonly status: 'signedIn'; readonly account: Account };

/** Who is signed in. The session itself is a cookie that scripts cannot read. */
@Service()
export class AccountStore {
  readonly #api = inject(Api);
  readonly #drafts = inject(Drafts);
  readonly #state = signal<State>({ status: 'loading' });
  #lastWorkshop: string | undefined;

  readonly status = computed(() => this.#state().status);
  readonly account = computed(() => {
    const state = this.#state();
    return state.status === 'signedIn' ? state.account : undefined;
  });
  /** Only a demo workshop may keep values of the emulator. */
  readonly isDemo = computed(() => (this.account()?.workshop.expiresAt ?? null) !== null);

  constructor() {
    // Unsaved changes stay in their drafts and wait for the next sign-in.
    inject(SessionEnd).detected.subscribe(() => this.#state.set({ status: 'signedOut' }));
  }

  async load(): Promise<void> {
    if (this.status() === 'signedIn') return;
    this.#state.set({ status: 'loading' });
    try {
      this.#enter(await this.#api.readAccount());
    } catch (error) {
      const signedOut = error instanceof ApiError && error.status === 401;
      this.#state.set({ status: signedOut ? 'signedOut' : 'unreachable' });
    }
  }

  async login(input: LoginInput): Promise<void> {
    this.#enter(await this.#api.login(input));
  }

  async openDemo(): Promise<void> {
    this.#enter(await this.#api.openDemo());
  }

  async logout(): Promise<void> {
    await this.#api.logout();
    this.#drafts.clear();
    this.#state.set({ status: 'signedOut' });
  }

  #enter(account: Account): void {
    if (this.#lastWorkshop !== account.workshop.id) this.#drafts.clear();
    this.#lastWorkshop = account.workshop.id;
    this.#state.set({ status: 'signedIn', account });
  }
}
