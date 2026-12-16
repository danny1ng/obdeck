import type { SignalId } from '@obdeck/obd-core';

export type VehicleSnapshot = Readonly<Record<SignalId | 'voltage', number>>;

/** Voltages of one car in the situations of a battery check. */
interface Electrics {
  readonly resting: number;
  readonly cranking: number;
  readonly charging: number;
  readonly chargingLoaded: number;
}

export interface Car {
  readonly vin: string;
  readonly electrics: Electrics;
  readonly longTermTrim: number;
  /** Answer to `0101` without service and PID. */
  readonly status: string;
  /** Codes as pairs of bytes. */
  readonly stored: readonly string[];
  readonly pending: readonly string[];
  readonly permanent: readonly string[];
  readonly freezeFrame?: {
    readonly code: string;
    readonly values: Readonly<Record<SignalId, number>>;
  };
  readonly distanceSinceClearedKm: number;
}

const GOOD_ELECTRICS: Electrics = {
  resting: 12.5,
  cranking: 10.6,
  charging: 14.2,
  chargingLoaded: 13.9,
};

/** The VINs match the fictional vehicles of the demo workshop. */
export const CARS = {
  healthy: {
    vin: 'DEM00000000000003',
    electrics: GOOD_ELECTRICS,
    longTermTrim: 2.3,
    status: '00076500',
    stored: [],
    pending: [],
    permanent: [],
    distanceSinceClearedKm: 4_210,
  },
  misfire: {
    vin: 'DEM00000000000002',
    electrics: GOOD_ELECTRICS,
    longTermTrim: 10.9,
    status: '81076501',
    stored: ['0301'],
    pending: ['0301', '0171'],
    permanent: ['0301'],
    freezeFrame: {
      code: '0301',
      values: {
        rpm: 1_450,
        speed: 32,
        load: 58,
        throttle: 31,
        map: 71,
        maf: 9.8,
        stft1: 7.8,
        ltft1: 10.9,
        coolant: 82,
      },
    },
    distanceSinceClearedKm: 63,
  },
  weakBattery: {
    vin: 'DEM00000000000001',
    electrics: { resting: 12.1, cranking: 8.8, charging: 14.3, chargingLoaded: 13.8 },
    longTermTrim: 2.3,
    status: '00076500',
    stored: [],
    pending: [],
    permanent: [],
    distanceSinceClearedKm: 2_480,
  },
} as const satisfies Record<string, Car>;
export type CarId = keyof typeof CARS;

const LOOP_MS = 60_000;
export const CRANKING_MS = 1_000;

/** [second, speed in km/h, throttle in %] */
const DRIVE: readonly (readonly [number, number, number])[] = [
  [0, 0, 14],
  [8, 0, 14],
  [16, 32, 38],
  [24, 50, 24],
  [36, 52, 20],
  [44, 84, 46],
  [50, 80, 18],
  [57, 0, 14],
  [60, 0, 14],
];

function interpolate(second: number, column: 1 | 2): number {
  const next = DRIVE.findIndex(([at]) => at > second);
  const to = DRIVE[next];
  const from = DRIVE[next - 1];
  if (!to || !from) return DRIVE[0]![column];
  const ratio = (second - from[0]) / (to[0] - from[0]);
  return from[column] + (to[column] - from[column]) * ratio;
}

function engineSpeed(speed: number): number {
  if (speed < 5) return 820;
  const ratio = [95, 55, 38, 29].find((perKmh) => speed * perKmh < 2_600) ?? 29;
  return Math.max(950, speed * ratio);
}

export interface Situation {
  /** Time since the starter began to turn, negative or `undefined` while the engine is off. */
  readonly sinceStartMs: number | undefined;
  /** Stays at idle instead of driving the loop. */
  readonly idle?: boolean;
  /** Headlights, rear window heater and blower. */
  readonly consumers?: boolean;
}

/** The car at one moment, on a looped 60 second city drive once the engine runs. */
export function snapshotOf(
  { electrics, longTermTrim }: Car,
  { sinceStartMs, idle = false, consumers = false }: Situation,
): VehicleSnapshot {
  const consumerDrop = consumers ? 0.3 : 0;
  const engineOff: VehicleSnapshot = {
    rpm: 0,
    speed: 0,
    throttle: 14,
    load: 0,
    map: 100,
    maf: 0,
    stft1: 0,
    ltft1: longTermTrim,
    coolant: 88,
    voltage: electrics.resting - consumerDrop,
  };
  if (sinceStartMs === undefined || sinceStartMs < 0) return engineOff;
  if (sinceStartMs < CRANKING_MS) {
    return { ...engineOff, rpm: 250, voltage: electrics.cranking };
  }

  const elapsedMs = sinceStartMs - CRANKING_MS;
  const second = idle ? 0 : (elapsedMs % LOOP_MS) / 1_000;
  const speed = interpolate(second, 1);
  const throttle = interpolate(second, 2);
  const wave = Math.sin(elapsedMs / 700);
  const rpm = engineSpeed(speed) + wave * 15;
  const load = 18 + (throttle - 14) * 1.7 + wave;
  return {
    rpm,
    speed,
    throttle,
    load,
    map: 30 + load * 0.7,
    maf: (rpm * load) / 8_500,
    stft1: wave * 2.5,
    ltft1: longTermTrim,
    coolant: 89 + Math.sin(elapsedMs / 9_000) * 2,
    voltage: (consumers ? electrics.chargingLoaded : electrics.charging) + wave * 0.05,
  };
}
