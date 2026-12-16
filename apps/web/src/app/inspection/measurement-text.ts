import type { Measurement } from '@obdeck/contracts';
import { formatReading } from '../dashboard/format';
import type { I18n } from '../i18n/i18n';

/** Battery and alternator are two situations in which the same voltage is measured. */
const readingOf = (signal: Measurement['signal']) =>
  signal === 'battery' || signal === 'alternator' ? 'voltage' : signal;

/** Value with unit, for example `12.5 V`. */
export function measurementText(
  { signal, value }: Pick<Measurement, 'signal' | 'value'>,
  i18n: I18n,
): string {
  const reading = readingOf(signal);
  const text = formatReading(reading, value, i18n.language());
  return `${text} ${i18n.translate(`units.${reading}`)}`;
}
