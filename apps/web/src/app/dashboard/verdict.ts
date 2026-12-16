import {
  CHARGING_RANGE,
  chargingVerdict,
  coolantVerdict,
  type Verdict,
} from '@obdeck/contracts';
import type { SessionState } from '@obdeck/obd-core';
import { engineState } from '../session/battery';

export { CHARGING_RANGE, chargingVerdict, coolantVerdict, type Verdict };

/**
 * Rates the alternator by the voltage while the engine runs. A resting battery is judged
 * in the battery check, not here.
 */
export function alternatorVerdict(session: SessionState): Verdict | undefined {
  const engine = engineState(session);
  if (engine === 'off') return { kind: 'info', label: 'engineOff' };
  if (engine === 'cranking') return { kind: 'info', label: 'cranking' };
  const voltage = session.readings.voltage?.value;
  if (engine === 'unknown' || voltage === undefined) return undefined;
  return chargingVerdict(voltage);
}
