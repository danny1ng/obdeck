import type { SignalId, Transport, Unsubscribe } from '@obdeck/obd-core';
import { coldStartAt, driveAt, type VehicleSnapshot } from './vehicle';

export type Scenario =
  | 'drive'
  | 'ignition-off'
  | 'unsupported-pid'
  | 'fragmented'
  | 'late-response'
  | 'connection-loss';

export interface EmulatorOptions {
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

/** PIDs 04-07, 0B-0D, 10, 11 and 20 / 40 / none. */
const MASKS: Readonly<Record<string, string>> = {
  '0100': '1E398001',
  '0120': '00000001',
  '0140': '00000000',
};

const LOSS_AFTER_COMMANDS = 40;

/** Behaves like an ELM327 adapter plugged into a car, at byte level. */
export class EmulatorTransport implements Transport {
  readonly #scenario: Scenario;
  readonly #latencyMs: number;
  readonly #coldStart: boolean;
  readonly #dataListeners = new Set<(chunk: Uint8Array) => void>();
  readonly #disconnectListeners = new Set<() => void>();
  readonly #encoder = new TextEncoder();
  readonly #decoder = new TextDecoder();
  #connected = false;
  #startedAt = 0;
  #echo = true;
  #spaces = true;
  #searched = false;
  #commandCount = 0;
  #delayedOnce = false;
  #ignition: boolean;
  #pending: ReturnType<typeof setTimeout> | undefined;

  constructor({
    scenario = 'drive',
    latencyMs = 40,
    coldStart = false,
  }: EmulatorOptions = {}) {
    this.#scenario = scenario;
    this.#latencyMs = latencyMs;
    this.#coldStart = coldStart;
    this.#ignition = scenario !== 'ignition-off';
  }

  /** Switching the ignition off stops the engine; the adapter stays powered. */
  setIgnition(on: boolean): void {
    if (on && !this.#ignition) this.#startedAt = performance.now();
    this.#ignition = on;
    this.#searched = false;
  }

  connect(): Promise<void> {
    this.#connected = true;
    this.#startedAt = performance.now();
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
    if (mask === undefined && encoder === undefined) return '?';
    const search = this.#searched ? '' : 'SEARCHING...\r';
    if (!this.#ignition) return `${search}UNABLE TO CONNECT`;
    this.#searched = true;
    if (this.#scenario === 'unsupported-pid' && command === '0110') return 'NO DATA';
    const data = mask ?? (encoder ? encoder[1](this.#vehicle()[encoder[0]]) : '');
    const hex = `41${command.slice(2)}${data}`;
    return search + (this.#spaces ? hex.replace(/..(?=.)/g, '$& ') : hex);
  }

  #vehicle(): VehicleSnapshot {
    const elapsed = performance.now() - this.#startedAt;
    const snapshot = this.#coldStart ? coldStartAt(elapsed) : driveAt(elapsed);
    return this.#ignition ? snapshot : { ...snapshot, voltage: 12.4 };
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
