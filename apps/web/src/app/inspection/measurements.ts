import type { Measurement } from '@obdeck/contracts';
import { isStale, type Reading, type SessionState } from '@obdeck/obd-core';
import { engineState, type BatteryTrack } from '../session/battery';

/** Meaningless while the engine stands still. */
const ENGINE_SIGNALS = ['rpm', 'load', 'map', 'maf', 'stft1', 'ltft1'] as const;

/** Takes the values worth keeping out of the live data, leaving out everything outdated. */
export function takeMeasurements({
  session,
  battery,
  now,
  clock,
  source,
}: {
  readonly session: SessionState;
  readonly battery: BatteryTrack;
  /** Time on the scale of the readings. */
  readonly now: number;
  /** The same moment as Unix time. */
  readonly clock: number;
  readonly source: Measurement['source'];
}): Measurement[] {
  const { status, readings } = session;
  if (status !== 'live' && status !== 'no-vehicle') return [];

  const items: Measurement[] = [];
  const add = (signal: Measurement['signal'], { value, at }: Reading) => {
    items.push({
      signal,
      value: Math.round(value * 100) / 100,
      takenAt: new Date(clock - (now - at)).toISOString(),
      source,
    });
  };
  const current = (id: 'voltage' | 'coolant' | (typeof ENGINE_SIGNALS)[number]) => {
    const reading = readings[id];
    return reading && !isStale(id, reading, now) ? reading : undefined;
  };

  if (battery.resting) add('battery', battery.resting);
  if (status !== 'live') return items;

  const isRunning = engineState(session) === 'running';
  const voltage = current('voltage');
  if (isRunning && voltage) add('alternator', voltage);
  const coolant = current('coolant');
  if (coolant) add('coolant', coolant);
  if (isRunning) {
    for (const id of ENGINE_SIGNALS) {
      const reading = current(id);
      if (reading) add(id, reading);
    }
  }
  return items;
}

/** Newer values replace older ones of the same signal. */
export function mergeMeasurements(
  stored: readonly Measurement[],
  taken: readonly Measurement[],
): Measurement[] {
  const bySignal = new Map([...stored, ...taken].map((item) => [item.signal, item]));
  return [...bySignal.values()];
}
