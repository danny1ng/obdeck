import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { de } from './de';
import { en, type Messages } from './en';
import { ru } from './ru';

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: Messages };
  }
}

export const LANGUAGES = { de: 'Deutsch', en: 'English', ru: 'Русский' } as const;
export type Language = keyof typeof LANGUAGES;

const STORAGE_KEY = 'obdeck.language';

function storedLanguage(): Language {
  const stored = localStorage.getItem(STORAGE_KEY);
  return stored !== null && stored in LANGUAGES ? (stored as Language) : 'de';
}

function applyToDocument(language: string) {
  document.documentElement.lang = language;
}

export const i18n = i18next.createInstance();

i18n.on('languageChanged', applyToDocument);

void i18n.use(initReactI18next).init({
  lng: storedLanguage(),
  fallbackLng: 'en',
  resources: {
    de: { translation: de },
    en: { translation: en },
    ru: { translation: ru },
  },
  interpolation: { escapeValue: false },
  initAsync: false,
});

export async function setLanguage(language: Language): Promise<void> {
  localStorage.setItem(STORAGE_KEY, language);
  await i18n.changeLanguage(language);
}
