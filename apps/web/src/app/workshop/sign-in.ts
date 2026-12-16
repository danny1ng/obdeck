import { Component, inject, signal } from '@angular/core';
import { email, form, FormRoot, required } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { AccountStore } from '../api/account-store';
import { ApiError } from '../api/api-error';
import { injectTranslate, type MessageKey } from '../i18n/i18n';
import { Drafts } from '../inspection/drafts';
import { Button } from '../ui/button';
import { LanguageSwitch } from '../ui/language-switch';
import { TextField } from '../ui/text-field';

const messageFor = (error: unknown): MessageKey => {
  const status = error instanceof ApiError ? error.status : undefined;
  if (status === 401) return 'signIn.wrong';
  return status === 429 ? 'signIn.tooMany' : 'signIn.failed';
};

@Component({
  selector: 'app-sign-in',
  imports: [Button, FormRoot, LanguageSwitch, RouterLink, TextField],
  host: { class: 'mx-auto flex min-h-dvh max-w-4xl flex-col gap-12 px-6 py-8' },
  template: `
    <header class="flex flex-wrap items-center justify-between gap-4">
      <a routerLink="/" class="text-2xl font-bold">OBDeck</a>
      <app-language-switch />
    </header>
    <main class="flex flex-1 flex-col justify-center gap-8">
      <h1 class="text-4xl font-bold">{{ t('signIn.title') }}</h1>
      @if (hasUnsaved) {
        <p class="rounded-md border border-warn p-4">{{ t('signIn.unsaved') }}</p>
      }
      @if (failure(); as failure) {
        <p role="alert" class="rounded-md border border-bad p-4">{{ t(failure) }}</p>
      }
      <div class="grid items-start gap-x-16 gap-y-10 md:grid-cols-2">
        <form [formRoot]="credentials" class="space-y-5">
          <app-text-field
            [label]="t('signIn.email')"
            [field]="credentials.email"
            type="email"
            autocomplete="username"
          />
          <app-text-field
            [label]="t('signIn.password')"
            [field]="credentials.password"
            type="password"
            autocomplete="current-password"
          />
          <button
            type="submit"
            appButton="primary"
            class="w-full"
            [disabled]="credentials().submitting()"
          >
            {{ t('signIn.submit') }}
          </button>
        </form>
        <div class="space-y-3">
          <button
            type="button"
            appButton
            class="min-h-14 w-full text-xl"
            [disabled]="opening()"
            (click)="openDemo()"
          >
            {{ t('signIn.demo') }}
          </button>
          <p class="text-dim">{{ t('signIn.demoHint') }}</p>
        </div>
      </div>
    </main>
  `,
})
export class SignIn {
  readonly #store = inject(AccountStore);
  protected readonly t = injectTranslate();
  protected readonly hasUnsaved = inject(Drafts).hasUnsaved;
  protected readonly failure = signal<MessageKey | undefined>(undefined);
  protected readonly opening = signal(false);

  protected readonly credentials = form(
    signal({ email: '', password: '' }),
    (path) => {
      required(path.email);
      email(path.email);
      required(path.password);
    },
    {
      submission: {
        action: async (field) => {
          await this.#try(() => this.#store.login(field().value()));
          return undefined;
        },
      },
    },
  );

  protected async openDemo(): Promise<void> {
    this.opening.set(true);
    await this.#try(() => this.#store.openDemo());
    this.opening.set(false);
  }

  async #try(action: () => Promise<void>): Promise<void> {
    this.failure.set(undefined);
    try {
      await action();
    } catch (error) {
      this.failure.set(messageFor(error));
    }
  }
}
