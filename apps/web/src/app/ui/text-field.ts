import { Component, computed, input } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { injectTranslate, type MessageKey } from '../i18n/i18n';
import { Input } from './input';

const ERRORS: Readonly<Record<string, MessageKey>> = {
  required: 'fieldErrors.required',
  vin: 'fieldErrors.vin',
  vinTaken: 'fieldErrors.vinTaken',
  year: 'fieldErrors.year',
  email: 'fieldErrors.email',
};

let count = 0;

/** A labelled text input that explains its error once the user has left it. */
@Component({
  selector: 'app-text-field',
  imports: [FormField, Input],
  host: { class: 'block space-y-1' },
  template: `
    <label [attr.for]="id" class="text-dim">{{ label() }}</label>
    <input
      appInput
      [id]="id"
      [type]="type()"
      [formField]="field()"
      [attr.inputmode]="inputMode()"
      [attr.autocomplete]="autocomplete()"
      [attr.placeholder]="placeholder()"
      [attr.aria-invalid]="error() ? true : null"
      [attr.aria-describedby]="error() ? id + '-error' : null"
    />
    @if (error(); as error) {
      <p [id]="id + '-error'">{{ error }}</p>
    }
  `,
})
export class TextField {
  readonly label = input.required<string>();
  readonly field = input.required<FieldTree<string>>();
  readonly type = input<'text' | 'email' | 'password' | 'tel'>('text');
  readonly inputMode = input<string>();
  /** Off by default: records of customers must not end up in the browser's suggestions. */
  readonly autocomplete = input('off');
  readonly placeholder = input<string>();

  readonly #t = injectTranslate();
  protected readonly id = `field-${(count += 1)}`;
  protected readonly error = computed(() => {
    const state = this.field()();
    const [first] = state.errors();
    if (!first || !state.touched()) return undefined;
    return this.#t(ERRORS[first.kind] ?? 'fieldErrors.required');
  });
}
