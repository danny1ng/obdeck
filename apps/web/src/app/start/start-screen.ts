import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { isWebBluetoothAvailable } from '../bluetooth/web-bluetooth-transport';
import { injectTranslate } from '../i18n/i18n';
import { SessionStore } from '../session/session-store';
import { Button } from '../ui/button';
import { LanguageSwitch } from '../ui/language-switch';

@Component({
  selector: 'app-start-screen',
  imports: [Button, LanguageSwitch, RouterLink],
  host: { class: 'mx-auto flex min-h-dvh max-w-4xl flex-col gap-12 px-6 py-8' },
  template: `
    <header class="flex flex-wrap items-center justify-between gap-4">
      <p class="text-2xl font-bold">OBDeck</p>
      <app-language-switch />
    </header>

    <main class="flex flex-1 flex-col justify-center gap-10">
      <h1 class="max-w-[18ch] text-5xl leading-tight font-bold text-balance md:text-6xl">
        {{ t('start.tagline') }}
      </h1>

      <div
        class="grid gap-x-12 gap-y-8"
        [class]="hasWorkshop ? 'md:grid-cols-3' : 'md:grid-cols-2'"
      >
        @if (hasWorkshop) {
          <div class="space-y-3">
            <a routerLink="/workshop" appButton class="min-h-14 w-full text-xl">
              {{ t('start.workshop') }}
            </a>
            <p class="text-dim">{{ t('start.workshopHint') }}</p>
          </div>
        }
        <div class="space-y-3">
          <a routerLink="/demo" appButton="primary" class="min-h-14 w-full text-xl">
            {{ t('start.demo') }}
          </a>
          <p class="text-dim">{{ t('start.demoHint') }}</p>
        </div>
        <div class="space-y-3">
          <button
            type="button"
            appButton
            class="min-h-14 w-full text-xl"
            [disabled]="!bluetooth || connecting()"
            (click)="connect()"
          >
            {{ t(connecting() ? 'start.connecting' : 'start.connect') }}
          </button>
          <p class="text-dim">
            {{ t(bluetooth ? 'start.connectHint' : 'start.unsupported') }}
          </p>
        </div>
      </div>

      @if (error(); as error) {
        <p role="alert" class="rounded-md border border-bad p-4">{{ error }}</p>
      }
    </main>

    <footer
      class="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3 border-t border-line pt-5 text-dim"
    >
      <p class="max-w-prose">{{ t('start.readOnly') }}</p>
      <nav class="flex gap-6">
        <a routerLink="/debug" class="underline underline-offset-4 hover:text-ink">
          {{ t('start.explorer') }}
        </a>
        <a
          href="https://github.com/danny1ng/obdeck"
          class="underline underline-offset-4 hover:text-ink"
        >
          {{ t('start.source') }}
        </a>
      </nav>
    </footer>
  `,
})
export class StartScreen {
  readonly #store = inject(SessionStore);
  readonly #router = inject(Router);
  protected readonly t = injectTranslate();
  protected readonly hasWorkshop = HAS_API;
  protected readonly bluetooth = isWebBluetoothAvailable();
  protected readonly connecting = computed(
    () => this.#store.session().status === 'connecting',
  );
  protected readonly error = computed(() => {
    const error = this.#store.error();
    return error && this.t(`errors.${error}`);
  });

  constructor() {
    void this.#store.leave();
  }

  protected async connect(): Promise<void> {
    if (await this.#store.connectAdapter()) await this.#router.navigate(['/live']);
  }
}
