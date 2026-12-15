export type Priority = 'fast' | 'medium' | 'slow';

export type SignalId =
  'rpm' | 'speed' | 'load' | 'throttle' | 'map' | 'maf' | 'stft1' | 'ltft1' | 'coolant';

export interface Signal {
  readonly id: SignalId;
  readonly pid: number;
  readonly priority: Priority;
  readonly unit: string;
  readonly byteLength: 1 | 2;
  /** SAE J1979 formula. `a` and `b` are the first two data bytes. */
  readonly decode: (a: number, b: number) => number;
}

const percent = (a: number) => (a * 100) / 255;
const fuelTrim = (a: number) => (a * 100) / 128 - 100;

export const SIGNALS: readonly Signal[] = [
  {
    id: 'rpm',
    pid: 0x0c,
    priority: 'fast',
    unit: 'rpm',
    byteLength: 2,
    decode: (a, b) => (a * 256 + b) / 4,
  },
  {
    id: 'speed',
    pid: 0x0d,
    priority: 'fast',
    unit: 'km/h',
    byteLength: 1,
    decode: (a) => a,
  },
  { id: 'load', pid: 0x04, priority: 'fast', unit: '%', byteLength: 1, decode: percent },
  {
    id: 'throttle',
    pid: 0x11,
    priority: 'fast',
    unit: '%',
    byteLength: 1,
    decode: percent,
  },
  {
    id: 'map',
    pid: 0x0b,
    priority: 'medium',
    unit: 'kPa',
    byteLength: 1,
    decode: (a) => a,
  },
  {
    id: 'maf',
    pid: 0x10,
    priority: 'medium',
    unit: 'g/s',
    byteLength: 2,
    decode: (a, b) => (a * 256 + b) / 100,
  },
  {
    id: 'stft1',
    pid: 0x06,
    priority: 'medium',
    unit: '%',
    byteLength: 1,
    decode: fuelTrim,
  },
  {
    id: 'ltft1',
    pid: 0x07,
    priority: 'medium',
    unit: '%',
    byteLength: 1,
    decode: fuelTrim,
  },
  {
    id: 'coolant',
    pid: 0x05,
    priority: 'slow',
    unit: '°C',
    byteLength: 1,
    decode: (a) => a - 40,
  },
];

export function decodeSignal(
  signal: Signal,
  payload: readonly number[],
): number | undefined {
  const [a, b = 0] = payload;
  if (a === undefined || payload.length < signal.byteLength) return undefined;
  return signal.decode(a, b);
}

/**
 * Decodes a "supported PIDs" mask. The first bit stands for PID `base + 1`.
 * Several ECUs may answer, so their masks are combined.
 */
export function decodeSupportedPids(
  base: number,
  payloads: readonly (readonly number[])[],
): Set<number> {
  const pids = new Set<number>();
  for (const payload of payloads) {
    payload.slice(0, 4).forEach((byte, index) => {
      for (let bit = 0; bit < 8; bit += 1) {
        if (byte & (0x80 >> bit)) pids.add(base + index * 8 + bit + 1);
      }
    });
  }
  return pids;
}
