import { expect, it } from 'vitest';
import { codeDescription, codeSystem } from './diagnosis-labels';

it('describes known codes in plain words and leaves others alone', () => {
  expect(codeDescription('P0301')).toBe('codes.p0301');
  expect(codeDescription('p0171')).toBe('codes.p0171');
  expect(codeDescription('P2463')).toBeUndefined();
});

it.each([
  ['P0301', 'codeSystem.ignition'],
  ['P0171', 'codeSystem.fuelAir'],
  ['P0420', 'codeSystem.emission'],
  ['P0500', 'codeSystem.speedIdle'],
  ['P0700', 'codeSystem.transmission'],
  ['P2463', 'codeSystem.emission'],
  ['P0100', 'codeSystem.fuelAir'],
  ['C0035', 'codeSystem.brakes'],
  ['C1234', 'codeSystem.chassis'],
  ['B1001', 'codeSystem.lighting'],
  ['B2001', 'codeSystem.doors'],
  ['B3001', 'codeSystem.airbag'],
  ['B0001', 'codeSystem.body'],
  ['U0100', 'codeSystem.network'],
])('puts %s into %s', (code, system) => {
  expect(codeSystem(code)).toBe(system);
});
