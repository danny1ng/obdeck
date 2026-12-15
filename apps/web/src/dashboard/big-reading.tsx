import type { ReadingId } from '@obdeck/obd-core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAlternator, useBattery, useReading, type ShownReading } from './use-reading';
import { AlternatorLabel, CoolantLabel } from './verdict-label';

function BigReading({
  name,
  label,
  unit,
  reading: { text, outdated },
  size,
  children,
}: {
  name: string;
  label: string;
  unit: string;
  reading: ShownReading;
  size: string;
  children?: ReactNode;
}) {
  return (
    <div data-testid={`reading-${name}`} data-outdated={outdated}>
      <p className="text-dim lg:text-xl">{label}</p>
      <p className={`reading ${size} ${outdated ? 'opacity-45' : ''}`}>
        {text}
        <span className="ml-[0.25em] text-[0.36em] font-medium text-dim">{unit}</span>
      </p>
      {children}
    </div>
  );
}

export function SignalReading({ id, size }: { id: ReadingId; size: string }) {
  const { t } = useTranslation();
  return (
    <BigReading
      name={id}
      label={t(`signals.${id}`)}
      unit={t(`units.${id}`)}
      reading={useReading(id)}
      size={size}
    >
      {id === 'coolant' && <CoolantLabel />}
    </BigReading>
  );
}

export function AlternatorReading({ size }: { size: string }) {
  const { t } = useTranslation();
  return (
    <BigReading
      name="alternator"
      label={t('power.alternator')}
      unit={t('units.voltage')}
      reading={useAlternator()}
      size={size}
    >
      <AlternatorLabel />
    </BigReading>
  );
}

export function BatteryReading({ size }: { size: string }) {
  const { t } = useTranslation();
  const { note, ...reading } = useBattery();
  return (
    <BigReading
      name="battery"
      label={t('power.battery')}
      unit={t('units.voltage')}
      reading={reading}
      size={size}
    >
      <p className="max-w-[24ch] lg:text-xl">
        {t(reading.outdated ? 'verdict.outdated' : `power.${note}`)}
      </p>
    </BigReading>
  );
}
