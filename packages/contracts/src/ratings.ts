export type VerdictKind = 'ok' | 'info' | 'warn' | 'bad';

export type VerdictLabel =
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

export interface Verdict {
  readonly kind: VerdictKind;
  readonly label: VerdictLabel;
}

export type CheckRating = 'good' | 'weak' | 'bad' | 'unknown';

export const CHARGING_RANGE = { from: 13.5, to: 14.8 } as const;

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

export function restRating(volts: number): CheckRating {
  if (volts >= 12.4) return 'good';
  return volts >= 12.1 ? 'weak' : 'bad';
}

export function crankingRating(volts: number): CheckRating {
  if (volts >= 9.6) return 'good';
  return volts >= 9.0 ? 'weak' : 'bad';
}

export function chargingRating(volts: number): CheckRating {
  if (volts > 14.8) return 'bad';
  if (volts >= 13.5) return 'good';
  return volts >= 12.5 ? 'weak' : 'bad';
}

export function loadedRating(volts: number): CheckRating {
  if (volts >= 13.2) return 'good';
  return volts >= 12.6 ? 'weak' : 'bad';
}
