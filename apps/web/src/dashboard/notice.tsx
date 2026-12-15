import { useTranslation } from 'react-i18next';
import { useSessionStore } from '../session/session-store';
import { Button } from '../ui/button';

/** Explains why values are missing or outdated and offers the way back. */
export function Notice() {
  const { t } = useTranslation();
  const status = useSessionStore((state) => state.session.status);
  const error = useSessionStore((state) => state.error);
  const mode = useSessionStore((state) => state.mode);
  const reconnect = useSessionStore((state) => state.reconnect);
  const retry = useSessionStore((state) => state.retry);
  const setIgnition = useSessionStore((state) => state.demo.setIgnition);
  if (status !== 'disconnected' && status !== 'no-vehicle') return null;

  const lost = status === 'disconnected';
  const act = () => {
    if (lost) void reconnect();
    else if (mode === 'demo') setIgnition(true);
    else void retry();
  };
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-warn bg-[#2a2413] px-5 py-3"
    >
      <strong className="text-xl">
        {t(lost ? 'dashboard.lostTitle' : 'dashboard.ignitionTitle')}
      </strong>
      <span>
        {lost && error
          ? t(`errors.${error}`)
          : t(lost ? 'dashboard.lostText' : 'dashboard.ignitionText')}
      </span>
      <Button look="primary" className="ml-auto" onClick={act}>
        {t(lost ? 'dashboard.reconnect' : 'dashboard.retry')}
      </Button>
    </div>
  );
}
