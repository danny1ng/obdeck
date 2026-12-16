import { INIT_COMMANDS, signalCommand, toCommand } from './commands';
import { readDiagnosis, type Diagnosis } from './diagnosis';
import { ConnectionLostError, ElmClient } from './elm-client';
import { parseVoltage } from './response';
import {
  decodeSignal,
  decodeSupportedPids,
  SIGNALS,
  type Priority,
  type Signal,
  type SignalId,
} from './signals';
import type { Transport, Unsubscribe } from './transport';

export type ReadingId = SignalId | 'voltage';

export interface Reading {
  readonly value: number;
  /** `performance.now()`, because the system clock may jump. */
  readonly at: number;
}

export type SessionStatus =
  'idle' | 'connecting' | 'no-vehicle' | 'live' | 'disconnected';

export interface SessionState {
  readonly status: SessionStatus;
  readonly adapter: string | undefined;
  readonly supported: readonly SignalId[];
  readonly readings: Readonly<Partial<Record<ReadingId, Reading>>>;
}

const CYCLE: Record<Priority, number> = { fast: 1, medium: 4, slow: 10 };
const STALE_AFTER_MS: Record<Priority, number> = {
  fast: 3_000,
  medium: 10_000,
  slow: 20_000,
};
const MAX_NO_DATA = 3;
const VOLTAGE_INTERVAL_MS = 2_000;
const MAX_SILENCE_MS = 10_000;
const MASK_BASES = [0x00, 0x20, 0x40] as const;

const INITIAL_STATE: SessionState = {
  status: 'idle',
  adapter: undefined,
  supported: [],
  readings: {},
};

export function isStale(id: ReadingId, reading: Reading, now: number): boolean {
  const priority = SIGNALS.find((signal) => signal.id === id)?.priority ?? 'slow';
  return now - reading.at > STALE_AFTER_MS[priority];
}

/** Connects to a vehicle and keeps its live readings up to date. */
export class ObdSession {
  readonly #transport: Transport;
  readonly #listeners = new Set<(state: SessionState) => void>();
  #client: ElmClient | undefined;
  #stopWatching: Unsubscribe | undefined;
  #voltageWatch: symbol | undefined;
  #onlyVoltage = false;
  #state: SessionState = INITIAL_STATE;

  constructor(transport: Transport) {
    this.#transport = transport;
  }

  get state(): SessionState {
    return this.#state;
  }

  subscribe(listener: (state: SessionState) => void): Unsubscribe {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Resolves once the session is `live` or `no-vehicle`. Polling continues on its own. */
  async connect(): Promise<void> {
    if (this.#state.status !== 'idle' && this.#state.status !== 'disconnected') return;
    this.#update({ ...INITIAL_STATE, status: 'connecting' });
    await this.#orDisconnect(async () => {
      await this.#transport.connect();
      this.#stopWatching = this.#transport.onDisconnect(() =>
        this.#update({ status: 'disconnected' }),
      );
      const client = new ElmClient(this.#transport);
      this.#client = client;
      for (const command of INIT_COMMANDS) await client.send(toCommand(command));
      const info = await client.send(toCommand('ATI'));
      if (info.kind === 'text') this.#update({ adapter: info.text });
      await this.#findVehicle(client);
    });
  }

  /** Looks for the vehicle again, for example after the ignition was switched on. */
  async retry(): Promise<void> {
    const client = this.#client;
    if (this.#state.status !== 'no-vehicle' || !client) return;
    this.#update({ status: 'connecting' });
    await this.#orDisconnect(() => this.#findVehicle(client));
  }

  /** Reads stored data in between the live values. Needs a `live` session. */
  async readDiagnosis(): Promise<Diagnosis> {
    const client = this.#client;
    if (this.#state.status !== 'live' || !client) {
      throw new ConnectionLostError('No vehicle connected');
    }
    return readDiagnosis((command) => client.send(command));
  }

  /**
   * Requests nothing but voltage and engine speed, to see short voltage drops. While the
   * engine starts, control units may fall silent, which does not end the session then.
   */
  focusOnVoltage(on: boolean): void {
    this.#onlyVoltage = on;
  }

  async disconnect(): Promise<void> {
    this.#client?.dispose();
    this.#client = undefined;
    this.#stopWatching?.();
    this.#stopWatching = undefined;
    this.#update({ status: 'disconnected' });
    await this.#transport.disconnect();
  }

  async #orDisconnect(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      await this.disconnect();
      throw error;
    }
  }

  async #findVehicle(client: ElmClient): Promise<void> {
    await this.#readVoltage(client);
    const pids = new Set<number>();
    for (const base of MASK_BASES) {
      if (base !== 0 && !pids.has(base)) break;
      const hex = base.toString(16).padStart(2, '0');
      const result = await client.send(toCommand(`01${hex}`));
      if (result.kind !== 'data') break;
      decodeSupportedPids(base, result.payloads).forEach((pid) => pids.add(pid));
    }
    const signals = SIGNALS.filter((signal) => pids.has(signal.pid));
    if (signals.length === 0) {
      this.#enterNoVehicle(client);
      return;
    }
    this.#update({ status: 'live', supported: signals.map((signal) => signal.id) });
    this.#runInBackground(client, this.#poll(client, signals));
  }

  #enterNoVehicle(client: ElmClient): void {
    this.#update({ status: 'no-vehicle', supported: [] });
    this.#runInBackground(client, this.#watchVoltage(client));
  }

  #runInBackground(client: ElmClient, task: Promise<void>): void {
    task.catch((error: unknown) => {
      if (!(error instanceof ConnectionLostError)) throw error;
      // `disconnect()` already ran if the client was replaced or removed.
      return this.#client === client ? this.disconnect() : undefined;
    });
  }

  /** The adapter is powered by the battery, so the voltage is available without ignition. */
  async #watchVoltage(client: ElmClient): Promise<void> {
    const watch = Symbol('voltage watch');
    this.#voltageWatch = watch;
    const isActive = () =>
      this.#voltageWatch === watch &&
      this.#client === client &&
      this.#state.status === 'no-vehicle';
    while (isActive()) {
      await this.#readVoltage(client);
      await new Promise((resolve) => setTimeout(resolve, VOLTAGE_INTERVAL_MS));
    }
  }

  async #poll(client: ElmClient, signals: readonly Signal[]): Promise<void> {
    const active = new Set(signals);
    const misses = new Map<SignalId, number>();
    for (let cycle = 0; active.size > 0; cycle += 1) {
      if (this.#onlyVoltage) {
        await this.#pollVoltage(client, signals);
        if (this.#isSilent()) active.clear();
        continue;
      }
      for (const signal of active) {
        if (cycle % CYCLE[signal.priority] !== 0) continue;
        const result = await client.send(signalCommand(signal));
        if (result.kind === 'data') {
          misses.delete(signal.id);
          const value = decodeSignal(signal, result.payloads[0] ?? []);
          if (value !== undefined) this.#setReading(signal.id, value);
        } else if (result.kind === 'error' && result.error === 'NO_DATA') {
          const count = (misses.get(signal.id) ?? 0) + 1;
          misses.set(signal.id, count);
          if (count >= MAX_NO_DATA) {
            active.delete(signal);
            this.#update({ supported: [...active].map(({ id }) => id) });
          }
        } else if (result.kind === 'error' && result.error === 'UNABLE_TO_CONNECT') {
          active.clear();
        }
      }
      if (cycle % CYCLE.slow === 0) await this.#readVoltage(client);
    }
    this.#enterNoVehicle(client);
  }

  /** Longer than any start of an engine takes, so the ignition must be off. */
  #isSilent(): boolean {
    const { rpm } = this.#state.readings;
    return rpm !== undefined && performance.now() - rpm.at > MAX_SILENCE_MS;
  }

  async #pollVoltage(client: ElmClient, signals: readonly Signal[]): Promise<void> {
    await this.#readVoltage(client);
    const rpm = signals.find(({ id }) => id === 'rpm');
    if (!rpm) return;
    const result = await client.send(signalCommand(rpm));
    const value =
      result.kind === 'data' ? decodeSignal(rpm, result.payloads[0] ?? []) : undefined;
    if (value !== undefined) this.#setReading('rpm', value);
  }

  async #readVoltage(client: ElmClient): Promise<void> {
    const result = await client.send(toCommand('ATRV'));
    const value = result.kind === 'text' ? parseVoltage(result.text) : undefined;
    if (value !== undefined) this.#setReading('voltage', value);
  }

  #setReading(id: ReadingId, value: number): void {
    this.#update({
      readings: { ...this.#state.readings, [id]: { value, at: performance.now() } },
    });
  }

  #update(patch: Partial<SessionState>): void {
    this.#state = { ...this.#state, ...patch };
    this.#listeners.forEach((listener) => listener(this.#state));
  }
}
