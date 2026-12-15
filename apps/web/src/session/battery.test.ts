import type { SessionState } from '@obdeck/obd-core';
import { expect, it } from 'vitest';
import { INITIAL_BATTERY, trackBattery } from './battery';

const live = (rpm: [number, number], voltage: [number, number]): SessionState => ({
  status: 'live',
  adapter: undefined,
  supported: [],
  readings: {
    rpm: { value: rpm[0], at: rpm[1] },
    voltage: { value: voltage[0], at: voltage[1] },
  },
});

it('keeps the resting voltage after the engine starts', () => {
  let track = trackBattery(INITIAL_BATTERY, live([0, 110], [12.5, 100]), 120);
  expect(track.resting?.value).toBe(12.5);
  track = trackBattery(track, live([850, 400], [14.2, 410]), 420);
  expect(track.resting?.value).toBe(12.5);
});

it('ignores the voltage drop while the engine is being started', () => {
  let track = trackBattery(INITIAL_BATTERY, live([0, 110], [12.5, 100]), 120);
  // The starter already pulls the voltage down, the last rpm reading is still zero.
  track = trackBattery(track, live([0, 190], [9.9, 200]), 210);
  track = trackBattery(track, live([250, 230], [9.9, 200]), 240);
  expect(track.resting?.value).toBe(12.5);
});

it('does not take an alternator reading for the battery after the engine stops', () => {
  let track = trackBattery(INITIAL_BATTERY, live([850, 110], [14.2, 100]), 120);
  track = trackBattery(track, live([0, 210], [14.2, 100]), 220);
  expect(track.resting).toBeUndefined();
  track = trackBattery(track, live([0, 410], [12.8, 400]), 420);
  expect(track.resting?.value).toBe(12.8);
});

it('has no battery value when the engine was running from the beginning', () => {
  const track = trackBattery(INITIAL_BATTERY, live([850, 110], [14.2, 100]), 120);
  expect(track.resting).toBeUndefined();
});
