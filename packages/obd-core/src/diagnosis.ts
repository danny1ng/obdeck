import { toCommand, type ElmCommand } from './commands';
import type { ElmResult } from './response';
import { decodeSignal, SIGNALS, type SignalId } from './signals';

export const READINESS_MONITORS = [
  'misfire',
  'fuelSystem',
  'components',
  'catalyst',
  'heatedCatalyst',
  'evaporativeSystem',
  'secondaryAir',
  'oxygenSensor',
  'oxygenSensorHeater',
  'egrSystem',
  'nmhcCatalyst',
  'noxAftertreatment',
  'boostPressure',
  'exhaustGasSensor',
  'particulateFilter',
] as const;
export type ReadinessMonitor = (typeof READINESS_MONITORS)[number];

export interface VehicleStatus {
  /** The engine warning light is requested. */
  readonly warningLight: boolean;
  readonly codeCount: number;
  /** Self-tests the car supports. Clearing codes resets them to incomplete. */
  readonly monitors: readonly {
    readonly id: ReadinessMonitor;
    readonly complete: boolean;
  }[];
}

export interface FreezeFrame {
  /** The code that caused the recording. */
  readonly code: string;
  readonly values: Readonly<Partial<Record<SignalId, number>>>;
}

/** `undefined` always means that the car did not give a trustworthy answer. */
export interface Diagnosis {
  readonly vin: string | undefined;
  readonly status: VehicleStatus | undefined;
  readonly stored: readonly string[] | undefined;
  readonly pending: readonly string[] | undefined;
  readonly permanent: readonly string[] | undefined;
  readonly freezeFrame: FreezeFrame | undefined;
  readonly distanceSinceClearedKm: number | undefined;
}

type Payloads = readonly (readonly number[])[];

const hex = (value: number, digits: number) =>
  value.toString(16).toUpperCase().padStart(digits, '0');

/** Two bytes as defined by SAE J2012, for example `0x0301` for `P0301`. */
export function decodeTroubleCode(high: number, low: number): string {
  const system = 'PCBU'[high >> 6]!;
  return `${system}${(high >> 4) & 0x3}${hex(((high & 0xf) << 8) | low, 3)}`;
}

/**
 * CAN cars put the number of codes first, so their answers have an odd length. Older
 * protocols send groups of three codes, filled up with zeros.
 */
export function decodeTroubleCodes(payloads: Payloads): string[] | undefined {
  const codes = new Set<string>();
  for (const payload of payloads) {
    const isCan = payload.length % 2 === 1;
    const count = isCan ? payload[0]! : payload.length / 2;
    const bytes = isCan ? payload.slice(1) : payload;
    if (count * 2 > bytes.length) return undefined;
    for (let index = 0; index < count * 2; index += 2) {
      const high = bytes[index]!;
      const low = bytes[index + 1]!;
      if (high !== 0 || low !== 0) codes.add(decodeTroubleCode(high, low));
    }
  }
  return [...codes];
}

/** CAN cars send one message, older protocols five numbered ones with four bytes each. */
export function decodeVin(payloads: Payloads): string | undefined {
  const parts = payloads.some(({ length }) => length > 5)
    ? payloads
    : [payloads.toSorted((a, b) => a[0]! - b[0]!).flatMap((payload) => payload.slice(1))];
  for (const part of parts) {
    const text = String.fromCharCode(...part.filter((byte) => byte >= 0x20));
    if (/^[A-HJ-NPR-Z0-9]{17}$/.test(text)) return text;
  }
  return undefined;
}

const CONTINUOUS: readonly ReadinessMonitor[] = ['misfire', 'fuelSystem', 'components'];
/** Bit 0 first. The fifth bit of petrol engines is no longer used. */
const PETROL: readonly (ReadinessMonitor | undefined)[] = [
  'catalyst',
  'heatedCatalyst',
  'evaporativeSystem',
  'secondaryAir',
  undefined,
  'oxygenSensor',
  'oxygenSensorHeater',
  'egrSystem',
];
const DIESEL: readonly (ReadinessMonitor | undefined)[] = [
  'nmhcCatalyst',
  'noxAftertreatment',
  undefined,
  'boostPressure',
  undefined,
  'exhaustGasSensor',
  'particulateFilter',
  'egrSystem',
];

export function decodeStatus(payloads: Payloads): VehicleStatus | undefined {
  const complete = new Map<ReadinessMonitor, boolean>();
  let warningLight = false;
  let codeCount = 0;
  let isValid = false;
  for (const payload of payloads) {
    const [a, b, c, d] = payload;
    if (a === undefined || b === undefined || c === undefined || d === undefined)
      continue;
    isValid = true;
    warningLight ||= (a & 0x80) !== 0;
    codeCount += a & 0x7f;
    const add = (id: ReadinessMonitor | undefined, supported: number, open: number) => {
      if (id && supported) complete.set(id, (complete.get(id) ?? true) && !open);
    };
    CONTINUOUS.forEach((id, bit) => add(id, b & (1 << bit), b & (0x10 << bit)));
    const others = b & 0x08 ? DIESEL : PETROL;
    others.forEach((id, bit) => add(id, c & (1 << bit), d & (1 << bit)));
  }
  if (!isValid) return undefined;
  return {
    warningLight,
    codeCount,
    monitors: READINESS_MONITORS.filter((id) => complete.has(id)).map((id) => ({
      id,
      complete: complete.get(id)!,
    })),
  };
}

type Send = (command: ElmCommand) => Promise<ElmResult>;

/** Asks once more if an answer was disturbed. `undefined` if there is no usable one. */
async function request(send: Send, text: string): Promise<Payloads | undefined> {
  const command = toCommand(text);
  let result = await send(command);
  if (result.kind === 'error' && result.error !== 'NO_DATA') result = await send(command);
  return result.kind === 'data' ? result.payloads : undefined;
}

async function readFreezeFrame(send: Send): Promise<FreezeFrame | undefined> {
  const [cause] = (await request(send, '020200')) ?? [];
  const [high, low] = cause ?? [];
  if (high === undefined || low === undefined || (high === 0 && low === 0)) {
    return undefined;
  }
  const values: Partial<Record<SignalId, number>> = {};
  for (const signal of SIGNALS) {
    const [payload] = (await request(send, `02${hex(signal.pid, 2)}00`)) ?? [];
    const value = payload && decodeSignal(signal, payload);
    if (value !== undefined) values[signal.id] = value;
  }
  return { code: decodeTroubleCode(high, low), values };
}

/** Reads everything that is stored in the car. Changes nothing there. */
export async function readDiagnosis(send: Send): Promise<Diagnosis> {
  const status = decodeStatus((await request(send, '0101')) ?? []);
  const readCodes = async (service: '03' | '07' | '0A') => {
    const payloads = await request(send, service);
    return payloads && decodeTroubleCodes(payloads);
  };

  let stored = await readCodes('03');
  // Some cars stay silent instead of reporting an empty list. The status tells which it is.
  if (stored === undefined && status?.codeCount === 0) stored = [];
  if (stored?.length === 0 && status !== undefined && status.codeCount > 0) {
    stored = undefined;
  }

  const [distance] = (await request(send, '0131')) ?? [];
  const [high, low] = distance ?? [];
  return {
    vin: decodeVin((await request(send, '0902')) ?? []),
    status,
    stored,
    pending: await readCodes('07'),
    permanent: await readCodes('0A'),
    freezeFrame: await readFreezeFrame(send),
    distanceSinceClearedKm:
      high === undefined || low === undefined ? undefined : high * 256 + low,
  };
}
