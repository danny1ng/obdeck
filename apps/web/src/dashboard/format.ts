import type { ReadingId } from '@obdeck/obd-core';

const ONE_DECIMAL = new Set<ReadingId>(['voltage', 'maf', 'stft1', 'ltft1']);
const SIGNED = new Set<ReadingId>(['stft1', 'ltft1']);

export function formatReading(id: ReadingId, value: number, language: string): string {
  const digits = ONE_DECIMAL.has(id) ? 1 : 0;
  // Single engine revolutions only make the number flicker.
  const shown = id === 'rpm' ? Math.round(value / 10) * 10 : value;
  return new Intl.NumberFormat(language, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: SIGNED.has(id) ? 'exceptZero' : 'auto',
    useGrouping: 'always',
  }).format(shown);
}
