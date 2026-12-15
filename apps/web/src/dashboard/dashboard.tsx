import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useSessionStore } from '../session/session-store';
import { Button, buttonClass } from '../ui/button';
import { AlternatorReading, BatteryReading, SignalReading } from './big-reading';
import { Dial, type DialScale } from './dial';
import { Notice } from './notice';
import { SignalRow } from './signal-row';
import { Traces } from './traces';
import { useFullscreen } from './use-fullscreen';
import { CHARGING_RANGE } from './verdict';
import { AlternatorLabel } from './verdict-label';
import { useAlternator, useReading } from './use-reading';

type View = 'gauges' | 'charts';

const RPM_SCALE: DialScale = {
  min: 0,
  max: 7_000,
  major: 1_000,
  minor: 250,
  divisor: 1_000,
  zones: [{ from: 6_000, to: 7_000, kind: 'bad' }],
};

const VOLTAGE_SCALE: DialScale = {
  min: 8,
  max: 16,
  major: 1,
  minor: 0.25,
  zones: [
    { ...CHARGING_RANGE, kind: 'ok' },
    { from: 14.85, to: 16, kind: 'bad' },
  ],
};

const STATUS_MARKS = {
  idle: 'bg-dim',
  connecting: 'bg-dim',
  live: 'bg-ok',
  'no-vehicle': 'bg-warn',
  disconnected: 'bg-bad',
} as const;

function DemoControls() {
  const { t } = useTranslation();
  const { ignition, setIgnition, unplug } = useSessionStore((state) => state.demo);
  const status = useSessionStore((state) => state.session.status);
  return (
    <fieldset className="flex items-center gap-1">
      <legend className="sr-only">{t('dashboard.demoControls')}</legend>
      <span className="mr-2 rounded bg-warn px-2.5 font-bold text-[#14100a]">DEMO</span>
      <Button
        look="quiet"
        aria-pressed={ignition}
        disabled={status === 'disconnected'}
        onClick={() => setIgnition(!ignition)}
      >
        {t('dashboard.ignition')}
      </Button>
      <Button look="quiet" disabled={status === 'disconnected'} onClick={unplug}>
        {t('dashboard.unplug')}
      </Button>
    </fieldset>
  );
}

function Header({ view, onView }: { view: View; onView: (view: View) => void }) {
  const { t } = useTranslation();
  const mode = useSessionStore((state) => state.mode);
  const { status, adapter } = useSessionStore((state) => state.session);
  const { isFullscreen, toggle } = useFullscreen();

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (event.code === 'KeyF') toggle();
      if (event.code === 'KeyV') onView(view === 'gauges' ? 'charts' : 'gauges');
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [toggle, onView, view]);

  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-2 text-lg">
      <p className="text-2xl font-bold">OBDeck</p>
      <p className="text-dim lg:max-[1400px]:hidden">
        {mode === 'demo' ? t('dashboard.demoCar') : adapter}
      </p>
      {mode === 'demo' && <DemoControls />}
      <output className="ml-auto flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className={`size-3 rounded-full ${STATUS_MARKS[status]}`}
        />
        {t(`status.${status}`)}
      </output>
      <fieldset className="flex gap-1">
        <legend className="sr-only">{t('dashboard.view')}</legend>
        {(['gauges', 'charts'] as const).map((item) => (
          <Button
            key={item}
            look="quiet"
            aria-pressed={view === item}
            aria-keyshortcuts="V"
            onClick={() => onView(item)}
          >
            {t(`dashboard.${item}`)}
          </Button>
        ))}
      </fieldset>
      <Button look="quiet" aria-keyshortcuts="F" onClick={toggle}>
        {t(isFullscreen ? 'dashboard.exitFullscreen' : 'dashboard.fullscreen')}
      </Button>
      <Link to="/" className={buttonClass('quiet')}>
        {t('dashboard.leave')}
      </Link>
    </header>
  );
}

function Gauges() {
  const { t } = useTranslation();
  const rpm = useReading('rpm');
  const alternator = useAlternator();
  const size = 'text-[clamp(3rem,5.4vw,6rem)]';
  return (
    <div className="grid min-h-0 flex-1 grid-cols-2 items-center gap-x-9 gap-y-6 lg:grid-cols-[1fr_minmax(15rem,0.55fr)_1fr]">
      <Dial
        name="rpm"
        label={t('signals.rpm')}
        unit={t('units.rpm')}
        reading={rpm}
        scale={RPM_SCALE}
      />
      <div className="order-last col-span-2 grid grid-cols-2 gap-8 lg:order-none lg:col-span-1 lg:grid-cols-1">
        <BatteryReading size={size} />
        <SignalReading id="coolant" size={size} />
      </div>
      <Dial
        name="alternator"
        label={t('power.alternator')}
        unit={t('units.voltage')}
        reading={alternator}
        scale={VOLTAGE_SCALE}
      >
        <AlternatorLabel />
      </Dial>
    </div>
  );
}

function Charts() {
  const size = 'text-[clamp(2.5rem,min(5vw,7vh),5.5rem)]';
  return (
    <div className="grid min-h-0 flex-1 gap-x-9 gap-y-6 lg:grid-cols-[minmax(16rem,0.45fr)_1fr]">
      <div className="grid grid-cols-2 content-evenly gap-4 lg:grid-cols-1">
        <SignalReading id="rpm" size={size} />
        <AlternatorReading size={size} />
        <BatteryReading size={size} />
        <SignalReading id="coolant" size={size} />
      </div>
      <Traces />
    </div>
  );
}

export function Dashboard() {
  const [view, setView] = useState<View>('gauges');
  return (
    <div className="flex min-h-dvh flex-col gap-4 px-4 pt-4 pb-7 lg:px-8">
      <Header view={view} onView={setView} />
      <Notice />
      <main className="flex flex-1 flex-col gap-5">
        <h1 className="sr-only">OBDeck</h1>
        {view === 'gauges' ? <Gauges /> : <Charts />}
        <SignalRow />
      </main>
    </div>
  );
}
