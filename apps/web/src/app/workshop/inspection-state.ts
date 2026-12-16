import { Component, input } from '@angular/core';
import type { Inspection } from '@obdeck/contracts';
import { injectTranslate } from '../i18n/i18n';

@Component({
  selector: 'app-inspection-state',
  host: { class: 'inline-flex items-center gap-2.5' },
  template: `
    <span
      aria-hidden="true"
      class="size-3 rounded-full"
      [class]="status() === 'completed' ? 'bg-ok' : 'border-2 border-warn'"
    ></span>
    {{ t(status() === 'completed' ? 'workshop.completed' : 'workshop.draft') }}
  `,
})
export class InspectionState {
  readonly status = input.required<Inspection['status']>();
  protected readonly t = injectTranslate();
}
