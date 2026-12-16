import { Component, computed, input } from '@angular/core';
import { injectTranslate } from '../i18n/i18n';
import type { DraftStatus } from './draft';

const MARKS: Readonly<Record<DraftStatus, string>> = {
  saved: 'rounded-full bg-ok',
  unsaved: 'rounded-full border-2 border-dim',
  saving: 'rounded-full border-2 border-dim',
  retrying: 'rotate-45 bg-warn',
  signedOut: 'rotate-45 bg-warn',
  conflict: 'bg-bad',
  refused: 'bg-bad',
};

@Component({
  selector: 'app-save-state',
  host: { role: 'status', class: 'flex items-center gap-2.5' },
  template: `
    <span aria-hidden="true" class="size-3 shrink-0" [class]="mark()"></span>
    {{ text() }}
  `,
})
export class SaveState {
  readonly status = input.required<DraftStatus>();
  readonly #t = injectTranslate();
  protected readonly mark = computed(() => MARKS[this.status()]);
  protected readonly text = computed(() => this.#t(`inspection.status.${this.status()}`));
}
