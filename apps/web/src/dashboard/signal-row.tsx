import type { SignalId } from '@obdeck/obd-core';
import { useTranslation } from 'react-i18next';
import { useSessionStore } from '../session/session-store';
import { useReading } from './use-reading';

const ROW: readonly {
  readonly id: SignalId;
  readonly max: number;
  readonly centered?: boolean;
}[] = [
  { id: 'speed', max: 220 },
  { id: 'load', max: 100 },
  { id: 'throttle', max: 100 },
  { id: 'map', max: 120 },
  { id: 'maf', max: 60 },
  { id: 'stft1', max: 25, centered: true },
  { id: 'ltft1', max: 25, centered: true },
];

function Bar({
  value,
  max,
  centered,
}: {
  value: number;
  max: number;
  centered: boolean;
}) {
  const ratio = Math.min(
    1,
    Math.max(0, centered ? (value + max) / (2 * max) : value / max),
  );
  if (!centered) {
    return (
      <div
        className="size-full origin-left rounded-full bg-trace transition-transform duration-150 ease-linear"
        style={{ transform: `scaleX(${ratio})` }}
      />
    );
  }
  return (
    <>
      <div className="absolute -inset-y-1 left-1/2 w-px bg-dim" />
      <div
        className="absolute -inset-y-1 w-1 -translate-x-1/2 rounded-full bg-trace transition-[left] duration-150 ease-linear"
        style={{ left: `${ratio * 100}%` }}
      />
    </>
  );
}

function SignalTile({ id, max, centered = false }: (typeof ROW)[number]) {
  const { t } = useTranslation();
  const { value, text, outdated } = useReading(id);
  return (
    <div
      data-testid={`reading-${id}`}
      data-outdated={outdated}
      className="min-w-0 border-t border-line pt-2.5"
    >
      <p className="text-dim">{t(`signals.${id}`)}</p>
      <p
        className={`reading text-[clamp(1.75rem,2.7vw,2.75rem)] ${outdated ? 'opacity-45' : ''}`}
      >
        {text}
        <span className="ml-[0.25em] text-[0.5em] font-medium text-dim">
          {t(`units.${id}`)}
        </span>
      </p>
      <div
        aria-hidden="true"
        className={`relative mt-2.5 h-1.5 rounded-full bg-control ${outdated ? 'opacity-45' : ''}`}
      >
        {value !== undefined && <Bar value={value} max={max} centered={centered} />}
      </div>
    </div>
  );
}

/** Secondary values. Signals the car does not support are left out. */
export function SignalRow() {
  const supported = useSessionStore((state) => state.session.supported);
  const items = ROW.filter(({ id }) => supported.includes(id));
  if (items.length === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-x-5 gap-y-4 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
      {items.map((item) => (
        <SignalTile key={item.id} {...item} />
      ))}
    </div>
  );
}
