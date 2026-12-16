import { Component, inject } from '@angular/core';
import { I18n, LANGUAGES, type Language } from '../i18n/i18n';
import { Button } from './button';

@Component({
  selector: 'app-language-switch',
  imports: [Button],
  template: `
    <fieldset class="flex gap-1">
      <legend class="sr-only">{{ t('start.language') }}</legend>
      @for (language of languages; track language.code) {
        <button
          type="button"
          appButton="quiet"
          [lang]="language.code"
          [attr.aria-pressed]="i18n.language() === language.code"
          (click)="i18n.setLanguage(language.code)"
        >
          {{ language.name }}
        </button>
      }
    </fieldset>
  `,
})
export class LanguageSwitch {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.translate;
  protected readonly languages = Object.entries(LANGUAGES).map(([code, name]) => ({
    code: code as Language,
    name,
  }));
}
