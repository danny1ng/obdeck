import { Component, computed, input } from '@angular/core';
import { injectTranslate } from '../i18n/i18n';
import type { Verdict } from './verdict';

const MARKS: Record<Verdict['kind'] | 'outdated', string> = {
  ok: 'rounded-full bg-ok',
  info: 'rounded-full bg-dim',
  warn: 'rotate-45 bg-warn',
  bad: 'bg-bad',
  outdated: 'rounded-full border-2 border-dim',
};

/** A worded rating. The shape differs per kind, so color never carries meaning alone. */
@Component({
  selector: 'app-verdict-label',
  host: { class: 'flex w-max max-w-[22ch] items-center gap-2.5' },
  template: `
    <span aria-hidden="true" class="size-3 shrink-0" [class]="mark()"></span>
    {{ text() }}
  `,
})
export class VerdictLabel {
  readonly verdict = input.required<Verdict>();
  readonly outdated = input(false);

  readonly #t = injectTranslate();
  protected readonly mark = computed(
    () => MARKS[this.outdated() ? 'outdated' : this.verdict().kind],
  );
  protected readonly text = computed(() =>
    this.#t(`verdict.${this.outdated() ? 'outdated' : this.verdict().label}`),
  );
}
