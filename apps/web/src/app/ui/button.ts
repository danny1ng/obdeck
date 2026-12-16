import { computed, Directive, input } from '@angular/core';

const STYLES = {
  plain: 'bg-control hover:bg-[#384752]',
  quiet: 'hover:bg-control aria-pressed:bg-control',
  primary: 'bg-ink font-semibold text-panel hover:bg-white',
} as const;

/** Gives buttons and links the look of a button: `<button type="button" appButton="quiet">`. */
@Directive({
  selector: 'button[appButton], a[appButton]',
  host: {
    class:
      'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-md px-4 py-1.5 outline-offset-2 outline-trace focus-visible:outline-2 disabled:cursor-default disabled:opacity-40',
    '[class]': 'style()',
  },
})
export class Button {
  readonly appButton = input<keyof typeof STYLES | ''>('');
  protected readonly style = computed(() => STYLES[this.appButton() || 'plain']);
}
