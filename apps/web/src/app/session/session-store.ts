import { Service, signal } from '@angular/core';
import { EmulatorTransport, type CarId } from '@obdeck/elm-emulator';
import {
  ConnectionLostError,
  ObdSession,
  type Diagnosis,
  type ReadingId,
  type SessionState,
  type Transport,
} from '@obdeck/obd-core';
import {
  AdapterInUseError,
  UnsupportedAdapterError,
  WebBluetoothTransport,
} from '../bluetooth/web-bluetooth-transport';
import { INITIAL_BATTERY, trackBattery, type BatteryTrack } from './battery';

export const HISTORY_MS = 60_000;
const REFRESH_MS = 100;

export interface HistoryPoint {
  readonly at: number;
  readonly values: Readonly<Partial<Record<ReadingId, number>>>;
}

export type ConnectError = 'adapterInUse' | 'unsupportedAdapter' | 'connectionFailed';
export type SessionMode = 'demo' | 'adapter';

const IDLE: SessionState = {
  status: 'idle',
  adapter: undefined,
  supported: [],
  readings: {},
};

function toConnectError(error: unknown): ConnectError | undefined {
  if (error instanceof AdapterInUseError) return 'adapterInUse';
  if (error instanceof UnsupportedAdapterError) return 'unsupportedAdapter';
  // The user closed the device chooser.
  if (error instanceof DOMException && error.name === 'NotFoundError') return undefined;
  return 'connectionFailed';
}

function toHistoryPoint({ readings }: SessionState, at: number): HistoryPoint {
  const values: Partial<Record<ReadingId, number>> = {};
  for (const [id, reading] of Object.entries(readings)) {
    values[id as ReadingId] = reading.value;
  }
  return { at, values };
}

/** The connection to the car, real or emulated, as signals for the screens. */
@Service()
export class SessionStore {
  readonly #mode = signal<SessionMode | undefined>(undefined);
  readonly #session = signal(IDLE);
  readonly #history = signal<readonly HistoryPoint[]>([]);
  readonly #battery = signal(INITIAL_BATTERY);
  readonly #now = signal(0);
  readonly #error = signal<ConnectError | undefined>(undefined);
  readonly #ignition = signal(true);
  readonly #car = signal<CarId>('healthy');
  readonly #engine = signal(true);
  readonly #consumers = signal(false);

  readonly mode = this.#mode.asReadonly();
  readonly session = this.#session.asReadonly();
  readonly history = this.#history.asReadonly();
  readonly battery = this.#battery.asReadonly();
  /** `performance.now()` of the last refresh; readings are judged against it. */
  readonly now = this.#now.asReadonly();
  readonly error = this.#error.asReadonly();
  /** Ignition of the emulated car. */
  readonly ignition = this.#ignition.asReadonly();
  /** Which emulated car is plugged in. */
  readonly car = this.#car.asReadonly();
  /** Engine runs or is being started; the ignition is on either way. */
  readonly engine = this.#engine.asReadonly();
  /** Headlights, rear window heater and blower of the emulated car. */
  readonly consumers = this.#consumers.asReadonly();

  #active: ObdSession | undefined;
  #emulator: EmulatorTransport | undefined;
  #timer: ReturnType<typeof setInterval> | undefined;

  startDemo(car: CarId = 'healthy'): void {
    const transport = new EmulatorTransport({ coldStart: true, car });
    void this.#open('demo', transport);
    this.#emulator = transport;
    this.#car.set(car);
    this.#ignition.set(true);
    this.#engine.set(true);
    this.#consumers.set(false);
  }

  /** Picks another emulated car and connects to it. */
  setCar(car: CarId): void {
    this.startDemo(car);
  }

  setEngine(on: boolean): void {
    this.#emulator?.setEngine(on);
    this.#engine.set(on);
  }

  setConsumers(on: boolean): void {
    this.#emulator?.setConsumers(on);
    this.#consumers.set(on);
  }

  /** Must be called from a user gesture. Resolves with `true` once connected. */
  async connectAdapter(): Promise<boolean> {
    const connected = await this.#open('adapter', new WebBluetoothTransport());
    if (!connected && this.#mode() === 'adapter') {
      const error = this.#error();
      await this.leave();
      this.#error.set(error);
    }
    return connected;
  }

  async reconnect(): Promise<void> {
    // The adapter may be in another car by now.
    this.#battery.set(INITIAL_BATTERY);
    await this.#run((session) => session.connect());
  }

  async retry(): Promise<void> {
    await this.#run((session) => session.retry());
  }

  async leave(): Promise<void> {
    const session = this.#active;
    this.#active = undefined;
    this.#emulator = undefined;
    clearInterval(this.#timer);
    this.#mode.set(undefined);
    this.#session.set(IDLE);
    this.#history.set([]);
    this.#battery.set(INITIAL_BATTERY);
    this.#error.set(undefined);
    await session?.disconnect();
  }

  setIgnition(on: boolean): void {
    this.#emulator?.setIgnition(on);
    this.#ignition.set(on);
    if (on) void this.retry();
  }

  unplug(): void {
    void this.#emulator?.disconnect();
  }

  /** Reads stored data from the running car. Resolves with everything it reported. */
  readDiagnosis(): Promise<Diagnosis> {
    const session = this.#active;
    if (!session) return Promise.reject(new ConnectionLostError('Not connected'));
    return session.readDiagnosis();
  }

  /** Requests nothing but voltage and engine speed, to catch the drop on start. */
  focusOnVoltage(on: boolean): void {
    this.#active?.focusOnVoltage(on);
  }

  #open(mode: SessionMode, transport: Transport): Promise<boolean> {
    void this.leave();
    const session = new ObdSession(transport);
    this.#active = session;
    this.#timer = setInterval(() => this.#refresh(), REFRESH_MS);
    this.#mode.set(mode);
    this.#session.set(session.state);
    return this.#run(() => session.connect());
  }

  /** Runs an action of the current session. Failures of an abandoned session are ignored. */
  async #run(action: (session: ObdSession) => Promise<void>): Promise<boolean> {
    const session = this.#active;
    if (!session) return false;
    this.#error.set(undefined);
    try {
      const done = action(session);
      this.#refresh();
      await done;
      return this.#active === session;
    } catch (error) {
      if (this.#active === session) this.#error.set(toConnectError(error));
      return false;
    } finally {
      this.#refresh();
    }
  }

  /** Readings arrive faster than anyone can read, so the UI takes 10 snapshots a second. */
  #refresh(): void {
    if (!this.#active) return;
    const now = performance.now();
    const session = this.#active.state;
    this.#now.set(now);
    this.#session.set(session);
    this.#battery.update((track: BatteryTrack) => trackBattery(track, session, now));
    if (session.status === 'live') {
      this.#history.update((history) => [
        ...history.filter(({ at }) => now - at < HISTORY_MS),
        toHistoryPoint(session, now),
      ]);
    }
  }
}
