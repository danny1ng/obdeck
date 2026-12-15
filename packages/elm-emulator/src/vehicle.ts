import type { SignalId } from '@obdeck/obd-core';

export type VehicleSnapshot = Readonly<Record<SignalId | 'voltage', number>>;

const LOOP_MS = 60_000;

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

/** Synthetic petrol car on a looped 60 second city drive. */
export function driveAt(elapsedMs: number): VehicleSnapshot {
  const second = (elapsedMs % LOOP_MS) / 1_000;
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
    ltft1: 2.3,
    coolant: 89 + Math.sin(elapsedMs / 9_000) * 2,
    voltage: 14.2 + wave * 0.05,
  };
}
