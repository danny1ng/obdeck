import { EmulatorTransport } from '@obdeck/elm-emulator';
import {
  ObdSession,
  type ReadingId,
  type SessionState,
  type Transport,
} from '@obdeck/obd-core';
import { create } from 'zustand';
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

interface SessionStore {
  readonly mode: 'demo' | 'adapter' | undefined;
  readonly session: SessionState;
  readonly history: readonly HistoryPoint[];
  readonly battery: BatteryTrack;
  /** `performance.now()` of the last refresh; readings are judged against it. */
  readonly now: number;
  readonly error: ConnectError | undefined;
  readonly startDemo: () => void;
  /** Must be called from a user gesture. Resolves with `true` once connected. */
  readonly connectAdapter: () => Promise<boolean>;
  readonly reconnect: () => Promise<void>;
  readonly retry: () => Promise<void>;
  readonly leave: () => Promise<void>;
  readonly demo: {
    readonly ignition: boolean;
    readonly setIgnition: (on: boolean) => void;
    readonly unplug: () => void;
  };
}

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

export const useSessionStore = create<SessionStore>()((set, get) => {
  let active: ObdSession | undefined;
  let emulator: EmulatorTransport | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;

  /** Readings arrive faster than anyone can read, so the UI takes 10 snapshots a second. */
  const refresh = () => {
    if (!active) return;
    const now = performance.now();
    const session = active.state;
    const { history } = get();
    const battery = trackBattery(get().battery, session, now);
    if (session.status === 'live') {
      const recent = history.filter(({ at }) => now - at < HISTORY_MS);
      set({ session, now, battery, history: [...recent, toHistoryPoint(session, now)] });
    } else {
      set({ session, now, battery });
    }
  };

  /** Runs an action of the current session. Failures of an abandoned session are ignored. */
  const run = async (
    action: (session: ObdSession) => Promise<void>,
  ): Promise<boolean> => {
    const session = active;
    if (!session) return false;
    set({ error: undefined });
    try {
      const done = action(session);
      refresh();
      await done;
      return active === session;
    } catch (error) {
      if (active === session) set({ error: toConnectError(error) });
      return false;
    } finally {
      refresh();
    }
  };

  const open = (mode: 'demo' | 'adapter', transport: Transport) => {
    void get().leave();
    active = new ObdSession(transport);
    timer = setInterval(refresh, REFRESH_MS);
    set({ mode, history: [], battery: INITIAL_BATTERY, session: active.state });
    return run((session) => session.connect());
  };

  return {
    mode: undefined,
    session: IDLE,
    history: [],
    battery: INITIAL_BATTERY,
    now: 0,
    error: undefined,

    startDemo: () => {
      const transport = new EmulatorTransport({ coldStart: true });
      void open('demo', transport);
      emulator = transport;
      set(({ demo }) => ({ demo: { ...demo, ignition: true } }));
    },

    connectAdapter: async () => {
      const connected = await open('adapter', new WebBluetoothTransport());
      if (!connected && get().mode === 'adapter') {
        const { error } = get();
        await get().leave();
        set({ error });
      }
      return connected;
    },

    reconnect: async () => {
      // The adapter may be in another car by now.
      set({ battery: INITIAL_BATTERY });
      await run((session) => session.connect());
    },

    retry: async () => {
      await run((session) => session.retry());
    },

    leave: async () => {
      const session = active;
      active = undefined;
      emulator = undefined;
      clearInterval(timer);
      set({
        mode: undefined,
        session: IDLE,
        history: [],
        battery: INITIAL_BATTERY,
        error: undefined,
      });
      await session?.disconnect();
    },

    demo: {
      ignition: true,
      setIgnition: (on) => {
        emulator?.setIgnition(on);
        set(({ demo }) => ({ demo: { ...demo, ignition: on } }));
        if (on) void get().retry();
      },
      unplug: () => {
        void emulator?.disconnect();
      },
    },
  };
});
