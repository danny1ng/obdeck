import {
  chargingVerdict,
  coolantVerdict,
  crankingRating,
  loadedRating,
  restRating,
  type CheckRating,
  type Diagnosis,
  type Inspection,
  type Measurement,
  type ReportLanguage,
  type Verdict,
} from '@obdeck/contracts';
import type {
  ReportFreezeValue,
  ReportMeasurement,
  ReportSnapshot,
} from './report-model';

function ratingVerdict(rating: CheckRating): Verdict | undefined {
  if (rating === 'unknown') return undefined;
  return {
    kind: rating === 'good' ? 'ok' : rating === 'weak' ? 'warn' : 'bad',
    label: rating === 'good' ? 'checkGood' : rating === 'weak' ? 'checkWeak' : 'checkBad',
  };
}

export function measurementVerdict({
  signal,
  value,
}: Pick<Measurement, 'signal' | 'value'>): Verdict | undefined {
  switch (signal) {
    case 'alternator':
      return chargingVerdict(value);
    case 'coolant':
      return coolantVerdict(value);
    case 'battery':
      return ratingVerdict(restRating(value));
    case 'cranking':
      return ratingVerdict(crankingRating(value));
    case 'alternatorLoaded':
      return ratingVerdict(loadedRating(value));
    default:
      return undefined;
  }
}

function toMeasurement(item: Measurement): ReportMeasurement {
  const verdict = measurementVerdict(item);
  return {
    signal: item.signal,
    value: item.value,
    takenAt: item.takenAt,
    source: item.source,
    verdict: verdict?.label,
    verdictKind: verdict?.kind,
  };
}

const FREEZE_ORDER = [
  'rpm',
  'speed',
  'load',
  'throttle',
  'map',
  'maf',
  'stft1',
  'ltft1',
  'coolant',
] as const;

function freezeValues(diagnosis: Diagnosis | null): {
  readonly values: readonly ReportFreezeValue[];
  readonly code: string | null;
} | null {
  if (!diagnosis?.freezeFrame) return null;
  const { code, values } = diagnosis.freezeFrame;
  return {
    code,
    values: values
      .toSorted((a, b) => FREEZE_ORDER.indexOf(a.signal) - FREEZE_ORDER.indexOf(b.signal))
      .map(({ signal, value }) => ({ signal, value })),
  };
}

export interface SnapshotSource {
  readonly language: ReportLanguage;
  readonly workshop: string;
  readonly inspection: Inspection;
  readonly vehicle: {
    readonly make: string;
    readonly model: string | null;
    readonly plate: string | null;
    readonly year: number | null;
    readonly engine: string | null;
    readonly vin: string | null;
  };
  readonly customerName: string;
  readonly builtAt: string;
}

/** Copies everything a report shows out of the records, without contact details or ids. */
export function buildSnapshot(source: SnapshotSource): ReportSnapshot {
  const { inspection, vehicle, language } = source;
  const { diagnosis } = inspection;
  const freeze = freezeValues(diagnosis);
  const hasSource = (kind: Measurement['source']) =>
    inspection.measurements.some((item) => item.source === kind) ||
    diagnosis?.source === kind;
  return {
    language,
    workshop: source.workshop,
    vin: vehicle.vin ?? diagnosis?.vin ?? null,
    make: vehicle.make,
    model: vehicle.model,
    plate: vehicle.plate,
    year: vehicle.year,
    engine: vehicle.engine,
    customerName: source.customerName,
    startedAt: inspection.startedAt,
    mileageKm: inspection.mileageKm,
    complaint: inspection.complaint,
    conclusion: inspection.conclusion,
    measurements: inspection.measurements.map(toMeasurement),
    codes: diagnosis
      ? {
          stored: diagnosis.stored,
          pending: diagnosis.pending,
          permanent: diagnosis.permanent,
        }
      : null,
    warningLight: diagnosis?.warningLight ?? null,
    freezeFrame: freeze?.values ?? null,
    freezeCode: freeze?.code ?? null,
    monitors: diagnosis?.monitors ?? [],
    distanceSinceClearedKm: diagnosis?.distanceSinceClearedKm ?? null,
    simulated: hasSource('emulator'),
    imported: hasSource('imported'),
    builtAt: source.builtAt,
  };
}
