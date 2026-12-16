import { computed, inject, Service, signal } from '@angular/core';
import type { Account, LoginInput } from '@obdeck/contracts';
import { Drafts } from '../inspection/drafts';
import {
  cacheScope,
  clearCachedResponses,
  isOfflineStatus,
  forgetAccount,
  rememberAccount,
  rememberedAccount,
} from '../offline/offline-cache';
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
      if (error instanceof ApiError && isOfflineStatus(error.status)) {
        // No network: stay signed in with what was remembered, screens show cached data.
        const cached = rememberedAccount();
        if (cached) {
          this.#enter(cached);
          return;
        }
      }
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
    try {
      await this.#api.logout();
    } catch {
      // Signing out locally still makes sense without a network.
    }
    this.#forget();
    this.#state.set({ status: 'signedOut' });
  }

  #enter(account: Account): void {
    const previous = cacheScope();
    // Local drafts and cached pages belong to one workshop only.
    if (previous !== '' && previous !== account.workshop.id) this.#forget();
    rememberAccount(account);
    this.#state.set({ status: 'signedIn', account });
  }

  #forget(): void {
    this.#drafts.clear();
    clearCachedResponses();
    forgetAccount();
  }
}
