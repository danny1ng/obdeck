import { isStale, type ReadingId } from '@obdeck/obd-core';
import { useTranslation } from 'react-i18next';
import { useSessionStore } from '../session/session-store';
import { engineState } from '../session/battery';
import { formatReading } from './format';

export interface ShownReading {
  readonly value: number | undefined;
  readonly text: string;
  /** The value no longer reflects the car and must not look live. */
  readonly outdated: boolean;
}

const NO_READING: ShownReading = { value: undefined, text: '–', outdated: false };

export function useReading(id: ReadingId): ShownReading {
  const { i18n } = useTranslation();
  const { status, readings } = useSessionStore((state) => state.session);
  const now = useSessionStore((state) => state.now);
  const reading = readings[id];

  // Without ignition only the voltage is still being read.
  if (!reading || (status === 'no-vehicle' && id !== 'voltage')) {
    return NO_READING;
  }
  return {
    value: reading.value,
    text: formatReading(id, reading.value, i18n.language),
    outdated: status === 'disconnected' || isStale(id, reading, now),
  };
}

/** The system voltage, shown as the alternator's only while the engine runs. */
export function useAlternator(): ShownReading {
  const engine = useSessionStore((state) => engineState(state.session));
  const voltage = useReading('voltage');
  return engine === 'running' ? voltage : NO_READING;
}

/** The voltage measured with the engine off, kept after the engine starts. */
export function useBattery(): ShownReading & {
  readonly note: 'measuredNow' | 'measuredBefore' | 'needsEngineOff';
} {
  const { i18n } = useTranslation();
  const { resting, offSince } = useSessionStore((state) => state.battery);
  const status = useSessionStore((state) => state.session.status);
  if (!resting) return { ...NO_READING, note: 'needsEngineOff' };
  return {
    value: resting.value,
    text: formatReading('voltage', resting.value, i18n.language),
    outdated: status === 'disconnected',
    note: offSince === undefined ? 'measuredBefore' : 'measuredNow',
  };
}
