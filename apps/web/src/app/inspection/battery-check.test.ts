import { describe, expect, it } from 'vitest';
import {
  chargingRating,
  crankingRating,
  INITIAL_CHECK,
  isSettled,
  loadedRating,
  restRating,
  toDone,
  toLoaded,
  updateCheck,
  type BatteryCheckState,
} from './battery-check';

/** Feeds 10 snapshots a second and returns the state after the given seconds. */
function run(
  state: BatteryCheckState,
  from: number,
  seconds: number,
  snapshot: (at: number) => { rpm?: number; voltage?: number },
) {
  for (let step = 0; step < seconds * 10; step += 1) {
    const at = from + step * 100;
    const { rpm = 0, voltage } = snapshot(at);
    state = updateCheck(state, { at, rpm, voltage });
  }
  return { state, at: from + seconds * 1000 };
}

describe('battery check', () => {
  const rest = (seconds: number, volts = 12.5) =>
    run(INITIAL_CHECK, 0, seconds, () => ({ rpm: 0, voltage: volts }));

  it('measures the resting voltage while the engine is off', () => {
    const { state, at } = rest(6);
    expect(state.phase).toBe('rest');
    expect(isSettled(state, at)).toBe(false);
    expect(state.samples).toHaveLength(51);
    expect(state.samples[0]?.at).toBe(900);
  });

  it('keeps the median before the start, the drop while cranking and charging voltage', () => {
    let { state, at } = rest(6, 12.4);
    ({ state, at } = run(state, at, 1, () => ({ rpm: 250, voltage: 9.2 })));
    expect(state.phase).toBe('start');
    ({ state, at } = run(state, at, 9, () => ({ rpm: 810, voltage: 14.3 })));
    expect(state.phase).toBe('charging');
    expect(state.rest?.value).toBe(12.4);
    expect(state.cranking?.value).toBe(9.2);
    expect(isSettled(state, at)).toBe(true);

    state = toLoaded(state, at);
    expect(state.phase).toBe('loaded');
    expect(state.charging?.value).toBe(14.3);

    ({ state, at } = run(state, at, 9, () => ({ rpm: 800, voltage: 13.6 })));
    state = toDone(state, at);
    expect(state.phase).toBe('done');
    expect(state.loaded?.value).toBe(13.6);
  });

  it('uses the median, so one outlier does not count', () => {
    let { state, at } = rest(6, 12.5);
    state = updateCheck(state, { at: at + 100, rpm: 0, voltage: 11.0 });
    state = updateCheck(state, { at: at + 200, rpm: 250, voltage: 10.1 });
    expect(state.rest?.value).toBeCloseTo(12.5, 0);
  });

  it('does not rate a start it did not see', () => {
    let { state, at } = rest(6);
    state = updateCheck(state, { at: at + 100, rpm: 900, voltage: 14.2 });
    expect(state.cranking).toBeUndefined();
    state = run(state, at + 200, 1, () => ({ rpm: 900, voltage: 14.2 })).state;
    expect(state.cranking).toBeUndefined();
  });

  it('ignores snapshots without a voltage', () => {
    const { state } = run(INITIAL_CHECK, 0, 2, () => ({ rpm: 0 }));
    expect(state.samples).toEqual([]);
  });

  it('starts over when the engine is stopped again', () => {
    let { state, at } = rest(6);
    ({ state, at } = run(state, at, 1, () => ({ rpm: 250, voltage: 9.8 })));
    ({ state, at } = run(state, at, 9, () => ({ rpm: 810, voltage: 14.2 })));
    expect(state.phase).toBe('charging');
    state = updateCheck(state, { at: at + 100, rpm: 0, voltage: 12.5 });
    expect(state.phase).toBe('rest');
    expect(state.cranking).toBeUndefined();
  });

  it('does not advance before the phase has settled', () => {
    let { state, at } = rest(6);
    ({ state, at } = run(state, at, 1, () => ({ rpm: 250, voltage: 9.8 })));
    ({ state, at } = run(state, at, 3, () => ({ rpm: 810, voltage: 14.2 })));
    expect(toLoaded(state, at)).toBe(state);
  });

  it.each([
    [restRating, 12.5, 'good'],
    [restRating, 12.4, 'good'],
    [restRating, 12.3, 'weak'],
    [restRating, 12.1, 'weak'],
    [restRating, 12.0, 'bad'],
    [crankingRating, 9.6, 'good'],
    [crankingRating, 9.5, 'weak'],
    [crankingRating, 9.0, 'weak'],
    [crankingRating, 8.9, 'bad'],
    [chargingRating, 14.2, 'good'],
    [chargingRating, 13.5, 'good'],
    [chargingRating, 13.4, 'weak'],
    [chargingRating, 12.5, 'weak'],
    [chargingRating, 12.4, 'bad'],
    [chargingRating, 14.9, 'bad'],
    [loadedRating, 13.9, 'good'],
    [loadedRating, 13.2, 'good'],
    [loadedRating, 13.1, 'weak'],
    [loadedRating, 12.6, 'weak'],
    [loadedRating, 12.5, 'bad'],
  ])('rates voltage', (rating, volts, expected) => {
    expect(rating(volts)).toBe(expected);
  });
});
