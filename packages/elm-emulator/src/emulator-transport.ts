import type { SignalId, Transport, Unsubscribe } from '@obdeck/obd-core';
import {
  CARS,
  CRANKING_MS,
  snapshotOf,
  type Car,
  type CarId,
  type VehicleSnapshot,
} from './vehicle';

export type Scenario =
  | 'drive'
  | 'ignition-off'
  | 'unsupported-pid'
  | 'fragmented'
  | 'late-response'
  | 'connection-loss';

export interface EmulatorOptions {
  readonly car?: CarId;
  readonly scenario?: Scenario;
  readonly latencyMs?: number;
  /** Begin with the engine off and start it, also after the ignition was off. */
  readonly coldStart?: boolean;
}

const clampByte = (value: number) => Math.min(255, Math.max(0, Math.round(value)));
const byte = (value: number) =>
  clampByte(value).toString(16).toUpperCase().padStart(2, '0');
const word = (value: number) => {
  const rounded = Math.min(65_535, Math.max(0, Math.round(value)));
  return byte(rounded >> 8) + byte(rounded & 0xff);
};

/** Inverse of the SAE J1979 formulas. */
const ENCODERS: Readonly<Record<string, readonly [SignalId, (value: number) => string]>> =
  {
    '010C': ['rpm', (value) => word(value * 4)],
    '010D': ['speed', byte],
    '0104': ['load', (value) => byte(value * 2.55)],
    '0111': ['throttle', (value) => byte(value * 2.55)],
    '010B': ['map', byte],
    '0110': ['maf', (value) => word(value * 100)],
    '0106': ['stft1', (value) => byte((value + 100) * 1.28)],
    '0107': ['ltft1', (value) => byte((value + 100) * 1.28)],
    '0105': ['coolant', (value) => byte(value + 40)],
  };

/** PIDs 01, 04-07, 0B-0D, 10, 11 and 20 / 31 and 40 / none. */
const MASKS: Readonly<Record<string, string>> = {
  '0100': '9E398001',
  '0120': '00008001',
  '0140': '00000000',
};

const LOSS_AFTER_COMMANDS = 40;
const COLD_START_MS = 5_000;

/** A CAN answer: the number of codes, then the codes. */
const codeList = (service: string, codes: readonly string[]) =>
  service + byte(codes.length) + codes.join('');

function freezeFrameAnswer(car: Car, pid: string): string | undefined {
  if (!car.freezeFrame) return pid === '02' ? '4202000000' : undefined;
  if (pid === '02') return `420200${car.freezeFrame.code}`;
  const encoder = ENCODERS[`01${pid}`];
  return encoder && `42${pid}00${encoder[1](car.freezeFrame.values[encoder[0]])}`;
}

/** The whole answer of the engine control unit in hex, or `undefined` for no data. */
function storedData(car: Car, command: string): string | undefined {
  switch (command) {
    case '0101':
      return `4101${car.status}`;
    case '0131':
      return `4131${word(car.distanceSinceClearedKm)}`;
    case '03':
      return codeList('43', car.stored);
    case '07':
      return codeList('47', car.pending);
    case '0A':
      return codeList('4A', car.permanent);
    case '0902':
      return `490201${Array.from(new TextEncoder().encode(car.vin), byte).join('')}`;
    default:
      return freezeFrameAnswer(car, command.slice(2, 4));
  }
}

const isStoredData = (command: string) =>
  /^(0101|0131|03|07|0A|0902|02..00)$/.test(command);

/** Up to seven bytes fit into one CAN frame. Longer answers are split and numbered. */
function toLines(hex: string, spaces: boolean): string {
  const spaced = (text: string) => (spaces ? text.replace(/..(?=.)/g, '$& ') : text);
  if (hex.length <= 14) return spaced(hex);
  const length = (hex.length / 2).toString(16).toUpperCase().padStart(3, '0');
  const frames = [hex.slice(0, 12), ...(hex.slice(12).match(/.{1,14}/g) ?? [])];
  const numbered = frames.map((frame, index) => {
    const data = index === 0 ? frame : frame.padEnd(14, 'A');
    return `${(index % 16).toString(16).toUpperCase()}:${spaces ? ' ' : ''}${spaced(data)}`;
  });
  return [length, ...numbered].join('\r');
}

/** Behaves like an ELM327 adapter plugged into a car, at byte level. */
export class EmulatorTransport implements Transport {
  readonly #scenario: Scenario;
  readonly #car: Car;
  readonly #latencyMs: number;
  readonly #coldStart: boolean;
  readonly #dataListeners = new Set<(chunk: Uint8Array) => void>();
  readonly #disconnectListeners = new Set<() => void>();
  readonly #encoder = new TextEncoder();
  readonly #decoder = new TextDecoder();
  #connected = false;
  /** When the starter begins to turn, or `undefined` while the engine stays off. */
  #startsAt: number | undefined;
  #idle = false;
  #consumers = false;
  #echo = true;
  #spaces = true;
  #searched = false;
  #commandCount = 0;
  #delayedOnce = false;
  #ignition: boolean;
  #pending: ReturnType<typeof setTimeout> | undefined;

  constructor({
    scenario = 'drive',
    car = 'healthy',
    latencyMs = 40,
    coldStart = false,
  }: EmulatorOptions = {}) {
    this.#scenario = scenario;
    this.#car = CARS[car];
    this.#latencyMs = latencyMs;
    this.#coldStart = coldStart;
    this.#ignition = scenario !== 'ignition-off';
  }

  /** Switching the ignition off stops the engine; the adapter stays powered. */
  setIgnition(on: boolean): void {
    if (on && !this.#ignition) this.#scheduleStart();
    this.#ignition = on;
    this.#searched = false;
  }

  /** Starts the engine, which then idles, or stops it with the ignition still on. */
  setEngine(on: boolean): void {
    this.#startsAt = on ? performance.now() : undefined;
    this.#idle = true;
  }

  /** Headlights, rear window heater and blower. */
  setConsumers(on: boolean): void {
    this.#consumers = on;
  }

  connect(): Promise<void> {
    this.#connected = true;
    this.#scheduleStart();
    this.#commandCount = 0;
    this.#reset();
    return Promise.resolve();
  }

  disconnect(): Promise<void> {
    if (!this.#connected) return Promise.resolve();
    this.#connected = false;
    clearTimeout(this.#pending);
    this.#pending = undefined;
    this.#disconnectListeners.forEach((listener) => listener());
    return Promise.resolve();
  }

  write(data: Uint8Array): Promise<void> {
    if (!this.#connected) return Promise.reject(new Error('Emulator is not connected'));
    this.#commandCount += 1;
    if (
      this.#scenario === 'connection-loss' &&
      this.#commandCount > LOSS_AFTER_COMMANDS
    ) {
      return this.disconnect();
    }
    // A real adapter aborts the running request when it receives anything.
    if (this.#pending !== undefined) {
      this.#respond('STOPPED\r\r>', this.#latencyMs);
      return Promise.resolve();
    }
    const command = this.#decoder
      .decode(data)
      .replace(/[\s\0]/g, '')
      .toUpperCase();
    const echo = this.#echo ? `${command}\r` : '';
    this.#respond(`${echo}${this.#answer(command)}\r\r>`, this.#delayFor(command));
    return Promise.resolve();
  }

  onData(listener: (chunk: Uint8Array) => void): Unsubscribe {
    this.#dataListeners.add(listener);
    return () => this.#dataListeners.delete(listener);
  }

  onDisconnect(listener: () => void): Unsubscribe {
    this.#disconnectListeners.add(listener);
    return () => this.#disconnectListeners.delete(listener);
  }

  #scheduleStart(): void {
    const delay = this.#coldStart ? COLD_START_MS : -CRANKING_MS;
    this.#startsAt = performance.now() + delay;
    this.#idle = false;
  }

  #reset(): void {
    this.#echo = true;
    this.#spaces = true;
    this.#searched = false;
  }

  #delayFor(command: string): number {
    if (this.#scenario === 'late-response' && command === '010C' && !this.#delayedOnce) {
      this.#delayedOnce = true;
      return 2_500;
    }
    return this.#latencyMs;
  }

  #answer(command: string): string {
    switch (command) {
      case 'ATZ':
        this.#reset();
        return '\r\rELM327 v1.5';
      case 'ATI':
        return 'ELM327 v1.5';
      case 'AT@1':
        return 'OBDII to RS232 Interpreter';
      case 'ATRV':
        return `${this.#vehicle().voltage.toFixed(1)}V`;
      case 'ATE0':
        this.#echo = false;
        return 'OK';
      case 'ATS0':
        this.#spaces = false;
        return 'OK';
      case 'ATL0':
      case 'ATH0':
      case 'ATSP0':
        return 'OK';
      default:
        return this.#answerObd(command);
    }
  }

  #answerObd(command: string): string {
    const mask = MASKS[command];
    const encoder = ENCODERS[command];
    const isStored = isStoredData(command);
    if (mask === undefined && encoder === undefined && !isStored) return '?';
    const search = this.#searched ? '' : 'SEARCHING...\r';
    if (!this.#ignition) return `${search}UNABLE TO CONNECT`;
    this.#searched = true;
    if (this.#scenario === 'unsupported-pid' && command === '0110') return 'NO DATA';

    const data = mask ?? (encoder ? encoder[1](this.#vehicle()[encoder[0]]) : '');
    const hex = isStored
      ? storedData(this.#car, command)
      : `41${command.slice(2)}${data}`;
    return search + (hex === undefined ? 'NO DATA' : toLines(hex, this.#spaces));
  }

  #vehicle(): VehicleSnapshot {
    const snapshot = snapshotOf(this.#car, {
      sinceStartMs:
        this.#startsAt === undefined ? undefined : performance.now() - this.#startsAt,
      idle: this.#idle,
      consumers: this.#consumers,
    });
    if (this.#ignition) return snapshot;
    return { ...snapshot, voltage: this.#car.electrics.resting - 0.1 };
  }

  #respond(text: string, delayMs: number): void {
    clearTimeout(this.#pending);
    this.#pending = setTimeout(() => {
      this.#pending = undefined;
      const size = this.#scenario === 'fragmented' ? 3 : 20;
      for (let start = 0; start < text.length; start += size) {
        const chunk = this.#encoder.encode(text.slice(start, start + size));
        this.#dataListeners.forEach((listener) => listener(chunk));
      }
    }, delayMs);
  }
}
