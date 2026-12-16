import type { Diagnosis as DiagnosisRecord } from '@obdeck/contracts';
import type { Diagnosis } from '@obdeck/obd-core';

/** Turns what the car said into the stored record. Missing answers stay `null`. */
export function toDiagnosisRecord(
  diagnosis: Diagnosis,
  source: DiagnosisRecord['source'],
  readAt: string,
): DiagnosisRecord {
  return {
    readAt,
    source,
    vin: diagnosis.vin ?? null,
    warningLight: diagnosis.status?.warningLight ?? null,
    stored: diagnosis.stored ? [...diagnosis.stored] : null,
    pending: diagnosis.pending ? [...diagnosis.pending] : null,
    permanent: diagnosis.permanent ? [...diagnosis.permanent] : null,
    freezeFrame: diagnosis.freezeFrame
      ? {
          code: diagnosis.freezeFrame.code,
          values: Object.entries(diagnosis.freezeFrame.values).map(([signal, value]) => ({
            signal: signal as DiagnosisRecord['freezeFrame'] extends null
              ? never
              : NonNullable<DiagnosisRecord['freezeFrame']>['values'][number]['signal'],
            value: value!,
          })),
        }
      : null,
    monitors: (diagnosis.status?.monitors ?? []).map(({ id, complete }) => ({
      id,
      complete,
    })),
    distanceSinceClearedKm: diagnosis.distanceSinceClearedKm ?? null,
  };
}
