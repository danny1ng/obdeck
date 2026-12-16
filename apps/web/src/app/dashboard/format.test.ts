import { expect, it } from 'vitest';
import { formatReading } from './format';

it.each([
  ['rpm', 2534, 'de', '2.530'],
  ['rpm', 834, 'en', '830'],
  ['voltage', 14.2, 'de', '14,2'],
  ['voltage', 14.2, 'en', '14.2'],
  ['ltft1', 2.34, 'en', '+2.3'],
  ['stft1', -0.78, 'de', '-0,8'],
  ['stft1', -0.01, 'en', '0.0'],
  ['coolant', 89.4, 'ru', '89'],
] as const)('formats %s %d in %s as %s', (id, value, language, expected) => {
  expect(formatReading(id, value, language)).toBe(expected);
});
