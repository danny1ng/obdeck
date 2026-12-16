import { Component, input, output } from '@angular/core';
import { injectTranslate } from '../i18n/i18n';
import { Button } from './button';

@Component({
  selector: 'app-load-failed',
  imports: [Button],
  host: {
    role: 'alert',
    class: 'flex flex-wrap items-center gap-4 rounded-md border border-bad p-4',
  },
  template: `
    {{ t(notFound() ? 'workshop.notFound' : 'workshop.loadFailed') }}
    @if (!notFound()) {
      <button type="button" appButton (click)="retry.emit()">
        {{ t('workshop.retry') }}
      </button>
    }
  `,
})
export class LoadFailed {
  readonly notFound = input(false);
  readonly retry = output();
  protected readonly t = injectTranslate();
}
