import type { Reading, SessionState } from '@obdeck/obd-core';

const RUNNING_RPM = 400;

export type EngineState = 'off' | 'cranking' | 'running' | 'unknown';

export function engineState({ status, readings }: SessionState): EngineState {
  // Without ignition the engine control unit is asleep.
  if (status === 'no-vehicle') return 'off';
  const rpm = readings.rpm?.value;
  if (rpm === undefined) return 'unknown';
  if (rpm === 0) return 'off';
  return rpm < RUNNING_RPM ? 'cranking' : 'running';
}

export interface BatteryTrack {
  /** Since when the engine has been off; `undefined` while it turns. */
  readonly offSince: number | undefined;
  /** Last voltage measured with the engine off. */
  readonly resting: Reading | undefined;
}

export const INITIAL_BATTERY: BatteryTrack = { offSince: 0, resting: undefined };

/**
 * The adapter measures one point, the system voltage. It belongs to the battery only
 * while the engine is off, so that value is kept for comparison once the engine runs.
 */
export function trackBattery(
  track: BatteryTrack,
  session: SessionState,
  now: number,
): BatteryTrack {
  if (session.status !== 'live' && session.status !== 'no-vehicle') return track;
  const engine = engineState(session);
  if (engine === 'unknown') return track;
  if (engine !== 'off') return { ...track, offSince: undefined };

  const offSince = track.offSince ?? now;
  const { voltage, rpm } = session.readings;
  // Starting the engine drops the voltage before the rpm reading changes. A value counts
  // only once a later rpm reading confirms that the engine was still off.
  const confirmed =
    session.status === 'no-vehicle' ||
    (rpm !== undefined && voltage !== undefined && rpm.at > voltage.at);
  const isResting = voltage !== undefined && voltage.at >= offSince && confirmed;
  return { offSince, resting: isResting ? voltage : track.resting };
}
