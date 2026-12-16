import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AccountStore } from '../api/account-store';
import { injectTranslate } from '../i18n/i18n';
import { Button } from '../ui/button';

@Component({
  selector: 'header[appWorkshopHeader]',
  imports: [Button, RouterLink, RouterLinkActive],
  host: {
    class:
      'flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line px-4 py-3 text-lg lg:px-8',
  },
  template: `
    <a routerLink="/" class="text-2xl font-bold">OBDeck</a>
    @if (store.isDemo()) {
      <span class="rounded bg-warn px-2.5 font-bold text-[#14100a]">DEMO</span>
    } @else {
      <span class="text-dim">{{ store.account()?.workshop?.name }}</span>
    }
    <nav class="ml-auto flex flex-wrap gap-1" [attr.aria-label]="t('workshop.title')">
      <a
        routerLink="/workshop"
        routerLinkActive="bg-control"
        ariaCurrentWhenActive="page"
        [routerLinkActiveOptions]="{ exact: true }"
        appButton="quiet"
      >
        {{ t('workshop.overview') }}
      </a>
      <button type="button" appButton="quiet" (click)="store.logout()">
        {{ t('workshop.signOut') }}
      </button>
    </nav>
  `,
})
export class WorkshopHeader {
  protected readonly store = inject(AccountStore);
  protected readonly t = injectTranslate();
}
