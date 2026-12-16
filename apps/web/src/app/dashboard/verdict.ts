import type { SessionState } from '@obdeck/obd-core';
import { engineState } from '../session/battery';

export interface Verdict {
  readonly kind: 'ok' | 'info' | 'warn' | 'bad';
  readonly label:
    | 'normal'
    | 'charging'
    | 'overcharging'
    | 'smartCharging'
    | 'undercharging'
    | 'engineOff'
    | 'cranking'
    | 'warmingUp'
    | 'overheating'
    | 'checkGood'
    | 'checkWeak'
    | 'checkBad';
}

export const CHARGING_RANGE = { from: 13.5, to: 14.8 } as const;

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

/** Rates a voltage that was measured while the engine ran. */
export function chargingVerdict(voltage: number): Verdict {
  if (voltage > CHARGING_RANGE.to) return { kind: 'bad', label: 'overcharging' };
  if (voltage >= CHARGING_RANGE.from) return { kind: 'ok', label: 'charging' };
  if (voltage >= 12.5) return { kind: 'info', label: 'smartCharging' };
  return { kind: 'warn', label: 'undercharging' };
}

export function coolantVerdict(celsius: number): Verdict {
  if (celsius < 70) return { kind: 'info', label: 'warmingUp' };
  if (celsius > 110) return { kind: 'bad', label: 'overheating' };
  return { kind: 'ok', label: 'normal' };
}
