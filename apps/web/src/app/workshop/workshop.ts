import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AccountStore } from '../api/account-store';
import { injectTranslate } from '../i18n/i18n';
import { Button } from '../ui/button';
import { SignIn } from './sign-in';

/** Frame of all pages that need an account. */
@Component({
  selector: 'app-workshop',
  imports: [Button, RouterOutlet, SignIn],
  template: `
    @switch (store.status()) {
      @case ('signedIn') {
        <router-outlet />
      }
      @case ('signedOut') {
        <app-sign-in />
      }
      @case ('unreachable') {
        <main class="grid min-h-dvh place-content-center justify-items-center gap-4 p-6">
          <p role="alert" class="text-xl">{{ t('workshop.unreachable') }}</p>
          <button type="button" appButton="primary" (click)="store.load()">
            {{ t('workshop.retry') }}
          </button>
        </main>
      }
    }
  `,
})
export class Workshop {
  protected readonly store = inject(AccountStore);
  protected readonly t = injectTranslate();

  constructor() {
    void this.store.load();
  }
}
