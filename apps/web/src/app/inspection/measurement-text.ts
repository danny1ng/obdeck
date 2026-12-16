import type { Measurement } from '@obdeck/contracts';
import type { ReadingId } from '@obdeck/obd-core';
import { formatReading } from '../dashboard/format';
import type { I18n } from '../i18n/i18n';

/** Battery, alternator and both values of the battery check are voltages. */
export const VOLTAGE_SIGNALS: ReadonlySet<Measurement['signal']> = new Set([
  'battery',
  'alternator',
  'cranking',
  'alternatorLoaded',
]);

export const readingOf = (signal: Measurement['signal']): ReadingId =>
  VOLTAGE_SIGNALS.has(signal)
    ? 'voltage'
    : (signal as Exclude<typeof signal, never> & ReadingId);

/** Value with unit, for example `12.5 V`. */
export function measurementText(
  { signal, value }: Pick<Measurement, 'signal' | 'value'>,
  i18n: I18n,
): string {
  const reading = readingOf(signal);
  const text = formatReading(reading, value, i18n.language());
  return `${text} ${i18n.translate(`units.${reading}`)}`;
}
