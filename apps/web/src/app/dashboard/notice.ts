import { Component, computed, inject } from '@angular/core';
import { injectTranslate } from '../i18n/i18n';
import { SessionStore } from '../session/session-store';
import { Button } from '../ui/button';

/** Explains why values are missing or outdated and offers the way back. */
@Component({
  selector: 'app-notice',
  imports: [Button],
  host: { class: 'contents' },
  template: `
    @if (problem(); as problem) {
      <div
        role="alert"
        class="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-warn bg-[#2a2413] px-5 py-3"
      >
        <strong class="text-xl">{{ t(problem.title) }}</strong>
        <span>{{ t(problem.text) }}</span>
        <button type="button" appButton="primary" class="ml-auto" (click)="act()">
          {{ t(problem.action) }}
        </button>
      </div>
    }
  `,
})
export class Notice {
  readonly #store = inject(SessionStore);
  protected readonly t = injectTranslate();

  protected readonly problem = computed(() => {
    const { status } = this.#store.session();
    const error = this.#store.error();
    if (status === 'disconnected') {
      return {
        title: 'dashboard.lostTitle',
        text: error ? (`errors.${error}` as const) : 'dashboard.lostText',
        action: 'dashboard.reconnect',
      } as const;
    }
    if (status === 'no-vehicle') {
      return {
        title: 'dashboard.ignitionTitle',
        text: 'dashboard.ignitionText',
        action: 'dashboard.retry',
      } as const;
    }
    return undefined;
  });

  protected act(): void {
    if (this.#store.session().status === 'disconnected') void this.#store.reconnect();
    else if (this.#store.mode() === 'demo') this.#store.setIgnition(true);
    else void this.#store.retry();
  }
}
