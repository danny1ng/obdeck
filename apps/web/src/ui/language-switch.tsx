import { useTranslation } from 'react-i18next';
import { LANGUAGES, setLanguage, type Language } from '../i18n';
import { Button } from './button';

export function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  return (
    <fieldset className="flex gap-1">
      <legend className="sr-only">{t('start.language')}</legend>
      {Object.entries(LANGUAGES).map(([code, name]) => (
        <Button
          key={code}
          look="quiet"
          lang={code}
          aria-pressed={i18n.language === code}
          onClick={() => void setLanguage(code as Language)}
        >
          {name}
        </Button>
      ))}
    </fieldset>
  );
}
