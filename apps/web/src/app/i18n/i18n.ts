import { computed, effect, inject, Service, signal } from '@angular/core';
import { de } from './de';
import { en, type Messages } from './en';
import { ru } from './ru';

export const LANGUAGES = { de: 'Deutsch', en: 'English', ru: 'Русский' } as const;
export type Language = keyof typeof LANGUAGES;

type KeyOf<Node> = {
  [Key in keyof Node & string]: Node[Key] extends string
    ? Key
    : `${Key}.${KeyOf<Node[Key]>}`;
}[keyof Node & string];
/** Path of a text, for example `start.demo`. The compiler rejects unknown ones. */
export type MessageKey = KeyOf<Messages>;

const MESSAGES: Readonly<Record<Language, Messages>> = { de, en, ru };
const STORAGE_KEY = 'obdeck.language';

function storedLanguage(): Language {
  const stored = localStorage.getItem(STORAGE_KEY);
  return stored !== null && stored in LANGUAGES ? (stored as Language) : 'de';
}

function flatten(node: object, prefix = ''): [string, string][] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[prefix + key, value] as [string, string]]
      : flatten(value as object, `${prefix}${key}.`),
  );
}

@Service()
export class I18n {
  readonly #language = signal(storedLanguage());
  readonly #texts = computed(() => new Map(flatten(MESSAGES[this.#language()])));
  readonly language = this.#language.asReadonly();

  constructor() {
    effect(() => {
      document.documentElement.lang = this.#language();
    });
  }

  setLanguage(language: Language): void {
    localStorage.setItem(STORAGE_KEY, language);
    this.#language.set(language);
  }

  /** Reads the language signal, so templates and computed values follow a change. */
  readonly translate = (
    key: MessageKey,
    values: Readonly<Record<string, string | number>> = {},
  ): string =>
    (this.#texts().get(key) ?? key).replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
      String(values[name] ?? ''),
    );

  formatDate(iso: string): string {
    return new Intl.DateTimeFormat(this.#language(), { dateStyle: 'medium' }).format(
      new Date(iso),
    );
  }

  formatDateTime(iso: string): string {
    return new Intl.DateTimeFormat(this.#language(), {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  }

  formatVoltage(volts: number): string {
    const text = new Intl.NumberFormat(this.#language(), {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(volts);
    return `${text} V`;
  }

  formatNumber(value: number): string {
    return new Intl.NumberFormat(this.#language()).format(value);
  }
}

export type Translate = I18n['translate'];
export const injectTranslate = (): Translate => inject(I18n).translate;
