import type { SessionState } from '@obdeck/obd-core';
import { describe, expect, it } from 'vitest';
import { coolantVerdict, alternatorVerdict } from './verdict';

const state = (
  voltage: number,
  rpm?: number,
  status: SessionState['status'] = 'live',
): SessionState => ({
  status,
  adapter: undefined,
  supported: [],
  readings: {
    voltage: { value: voltage, at: 0 },
    ...(rpm === undefined ? {} : { rpm: { value: rpm, at: 0 } }),
  },
});

describe('alternatorVerdict', () => {
  it.each([
    [14.2, 'ok', 'charging'],
    [13.5, 'ok', 'charging'],
    [14.8, 'ok', 'charging'],
    [14.9, 'bad', 'overcharging'],
    [13.0, 'info', 'smartCharging'],
    [12.4, 'warn', 'undercharging'],
  ])('rates %d V with a running engine as %s', (voltage, kind, label) => {
    expect(alternatorVerdict(state(voltage, 800))).toEqual({ kind, label });
  });

  it('does not rate the voltage while the engine is off', () => {
    const engineOff = { kind: 'info', label: 'engineOff' };
    expect(alternatorVerdict(state(12.4, 0))).toEqual(engineOff);
    expect(alternatorVerdict(state(12.4, 800, 'no-vehicle'))).toEqual(engineOff);
  });

  it('does not rate the voltage drop while starting', () => {
    expect(alternatorVerdict(state(9.9, 250))?.label).toBe('cranking');
  });

  it('stays silent when the engine state is unknown', () => {
    expect(alternatorVerdict(state(12.4))).toBeUndefined();
  });
});

describe('coolantVerdict', () => {
  it.each([
    [40, 'info', 'warmingUp'],
    [90, 'ok', 'normal'],
    [115, 'bad', 'overheating'],
  ])('rates %d °C as %s', (value, kind, label) => {
    expect(coolantVerdict(value)).toEqual({ kind, label });
  });
});
