import type { Measurement } from '@obdeck/contracts';
import type { SessionState } from '@obdeck/obd-core';
import { describe, expect, it } from 'vitest';
import { mergeMeasurements, takeMeasurements } from './measurements';

const CLOCK = Date.parse('2026-12-16T10:00:00.000Z');
const NOW = 100_000;

const session = (
  values: Readonly<Record<string, number>>,
  status: SessionState['status'] = 'live',
): SessionState => ({
  status,
  adapter: undefined,
  supported: [],
  readings: Object.fromEntries(
    Object.entries(values).map(([id, value]) => [id, { value, at: NOW }]),
  ),
});

const take = (
  state: SessionState,
  resting?: { readonly value: number; readonly at: number },
) =>
  takeMeasurements({
    session: state,
    battery: { offSince: undefined, resting },
    now: NOW,
    clock: CLOCK,
    source: 'adapter',
  });

const signals = (items: readonly Measurement[]) => items.map(({ signal }) => signal);

describe('takeMeasurements', () => {
  it('takes battery, alternator and engine values while the engine runs', () => {
    const items = take(
      session({ rpm: 812.25, voltage: 14.2, coolant: 90, load: 17.647, speed: 0 }),
      { value: 12.5, at: NOW - 60_000 },
    );
    expect(items).toEqual([
      {
        signal: 'battery',
        value: 12.5,
        takenAt: '2026-12-16T09:59:00.000Z',
        source: 'adapter',
      },
      {
        signal: 'alternator',
        value: 14.2,
        takenAt: '2026-12-16T10:00:00.000Z',
        source: 'adapter',
      },
      {
        signal: 'coolant',
        value: 90,
        takenAt: '2026-12-16T10:00:00.000Z',
        source: 'adapter',
      },
      {
        signal: 'rpm',
        value: 812.25,
        takenAt: '2026-12-16T10:00:00.000Z',
        source: 'adapter',
      },
      {
        signal: 'load',
        value: 17.65,
        takenAt: '2026-12-16T10:00:00.000Z',
        source: 'adapter',
      },
    ]);
  });

  it('does not mistake the battery for the alternator with the engine off', () => {
    const state = session({ rpm: 0, voltage: 12.4, coolant: 20, stft1: 0, load: 0 });
    expect(signals(take(state, { value: 12.4, at: NOW }))).toEqual([
      'battery',
      'coolant',
    ]);
  });

  it('takes only the battery without ignition', () => {
    const state = session({ rpm: 800, voltage: 12.4, coolant: 90 }, 'no-vehicle');
    expect(signals(take(state, { value: 12.4, at: NOW }))).toEqual(['battery']);
  });

  it('takes nothing that is outdated', () => {
    const state = session({ rpm: 800, voltage: 14.2, coolant: 90 });
    const old = { value: 90, at: NOW - 60_000 };
    expect(
      signals(take({ ...state, readings: { ...state.readings, coolant: old } })),
    ).toEqual(['alternator', 'rpm']);
    expect(take({ ...state, status: 'disconnected' }, { value: 12.5, at: NOW })).toEqual(
      [],
    );
  });
});

it('mergeMeasurements replaces repeated signals and keeps the others', () => {
  const item = (signal: Measurement['signal'], value: number): Measurement => ({
    signal,
    value,
    takenAt: '2026-12-16T10:00:00.000Z',
    source: 'adapter',
  });
  expect(
    mergeMeasurements(
      [item('battery', 12.5), item('alternator', 14.1)],
      [item('rpm', 800), item('alternator', 14.3)],
    ),
  ).toEqual([item('battery', 12.5), item('alternator', 14.3), item('rpm', 800)]);
});
