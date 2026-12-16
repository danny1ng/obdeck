import type { Diagnosis, Measurement, ReportLanguage } from '@obdeck/contracts';

/** A measurement with what it says at a glance. */
export interface ReportMeasurement {
  readonly signal: Measurement['signal'];
  readonly value: number;
  readonly takenAt: string;
  readonly source: Measurement['source'];
  /** Rating key, for example `charging` or `checkGood`. */
  readonly verdict: string | undefined;
  readonly verdictKind: 'ok' | 'info' | 'warn' | 'bad' | undefined;
}

export interface ReportFreezeValue {
  readonly signal: NonNullable<Diagnosis['freezeFrame']>['values'][number]['signal'];
  readonly value: number;
}

export interface ReportTroubleCodes {
  readonly stored: readonly string[] | null;
  readonly pending: readonly string[] | null;
  readonly permanent: readonly string[] | null;
}

/** Everything a report shows. Contains no contact details or internal ids. */
export interface ReportSnapshot {
  readonly language: ReportLanguage;
  readonly workshop: string;
  readonly vin: string | null;
  readonly make: string;
  readonly model: string | null;
  readonly plate: string | null;
  readonly year: number | null;
  readonly engine: string | null;
  readonly customerName: string;
  readonly startedAt: string;
  readonly mileageKm: number | null;
  readonly complaint: string | null;
  readonly conclusion: string | null;
  readonly measurements: readonly ReportMeasurement[];
  readonly codes: ReportTroubleCodes | null;
  readonly warningLight: boolean | null;
  readonly freezeFrame: readonly ReportFreezeValue[] | null;
  readonly freezeCode: string | null;
  readonly monitors: readonly { readonly id: string; readonly complete: boolean }[];
  readonly distanceSinceClearedKm: number | null;
  readonly simulated: boolean;
  readonly imported: boolean;
  readonly builtAt: string;
}
