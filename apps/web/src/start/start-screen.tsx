import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { isWebBluetoothAvailable } from '../bluetooth/web-bluetooth-transport';
import { useSessionStore } from '../session/session-store';
import { Button, buttonClass } from '../ui/button';
import { LanguageSwitch } from '../ui/language-switch';

export function StartScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const error = useSessionStore((state) => state.error);
  const connecting = useSessionStore((state) => state.session.status === 'connecting');
  const connectAdapter = useSessionStore((state) => state.connectAdapter);
  const bluetooth = isWebBluetoothAvailable();

  const connect = async () => {
    if (await connectAdapter()) await navigate('/live');
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-4xl flex-col gap-12 px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-2xl font-bold">OBDeck</p>
        <LanguageSwitch />
      </header>

      <main className="flex flex-1 flex-col justify-center gap-10">
        <h1 className="max-w-[18ch] text-5xl leading-tight font-bold text-balance md:text-6xl">
          {t('start.tagline')}
        </h1>

        <div className="grid gap-x-12 gap-y-8 md:grid-cols-2">
          <div className="space-y-3">
            <Link
              to="/demo"
              className={`${buttonClass('primary')} min-h-14 w-full text-xl`}
            >
              {t('start.demo')}
            </Link>
            <p className="text-dim">{t('start.demoHint')}</p>
          </div>
          <div className="space-y-3">
            <Button
              className="min-h-14 w-full text-xl"
              disabled={!bluetooth || connecting}
              onClick={() => void connect()}
            >
              {connecting ? t('start.connecting') : t('start.connect')}
            </Button>
            <p className="text-dim">
              {bluetooth ? t('start.connectHint') : t('start.unsupported')}
            </p>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-md border border-bad p-4">
            {t(`errors.${error}`)}
          </p>
        )}
      </main>

      <footer className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3 border-t border-line pt-5 text-dim">
        <p className="max-w-prose">{t('start.readOnly')}</p>
        <nav className="flex gap-6">
          <Link to="/debug" className="underline underline-offset-4 hover:text-ink">
            {t('start.explorer')}
          </Link>
          <a
            href="https://github.com/danny1ng/obdeck"
            className="underline underline-offset-4 hover:text-ink"
          >
            {t('start.source')}
          </a>
        </nav>
      </footer>
    </div>
  );
}
