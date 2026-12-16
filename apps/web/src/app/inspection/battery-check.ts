/** One voltage sample. Time is `performance.now()` of the snapshot. */
export interface Sample {
  readonly at: number;
  readonly value: number;
}

export interface CheckEvent {
  readonly at: number;
  /** `undefined` until the engine control unit answers. */
  readonly rpm: number | undefined;
  readonly voltage: number | undefined;
}

export type CheckPhase = 'rest' | 'start' | 'charging' | 'loaded' | 'done';
export type CheckRating = 'good' | 'weak' | 'bad' | 'unknown';

export interface BatteryCheckState {
  readonly phase: CheckPhase;
  readonly phaseStartedAt: number | undefined;
  readonly samples: readonly Sample[];
  readonly rest: Sample | undefined;
  readonly cranking: Sample | undefined;
  readonly charging: Sample | undefined;
  readonly loaded: Sample | undefined;
}

/** How long a phase must settle before its value counts. */
export const SETTLE_MS = 8_000;
/** Samples older than this before the end of a phase do not count. */
export const WINDOW_MS = 5_000;
const RUNNING_RPM = 400;

export const INITIAL_CHECK: BatteryCheckState = {
  phase: 'rest',
  phaseStartedAt: undefined,
  samples: [],
  rest: undefined,
  cranking: undefined,
  charging: undefined,
  loaded: undefined,
};

function middle(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 === 0
    ? (sorted[half - 1]! + sorted[half]!) / 2
    : sorted[half]!;
}

function recent(samples: readonly Sample[], at: number, window = WINDOW_MS): Sample[] {
  return samples.filter((sample) => at - sample.at <= window);
}

function medianSample(samples: readonly Sample[], at: number): Sample | undefined {
  const values = recent(samples, at).map(({ value }) => value);
  return values.length === 0 ? undefined : { at, value: middle(values) };
}

const start = (phase: CheckPhase, at: number): BatteryCheckState => ({
  ...INITIAL_CHECK,
  phase,
  phaseStartedAt: phase === 'rest' ? undefined : at,
});

/** Consumes one snapshot of the car and decides which phase of the check it belongs to. */
export function updateCheck(
  state: BatteryCheckState,
  event: CheckEvent,
): BatteryCheckState {
  const { at, rpm, voltage } = event;
  const sample = voltage === undefined ? undefined : { at, value: voltage };

  switch (state.phase) {
    case 'done':
      return state;

    case 'rest': {
      const off = rpm === 0 || rpm === undefined;
      if (off) {
        if (!sample) return state;
        return { ...state, samples: recent([...state.samples, sample], at) };
      }
      // The engine is turning: keep what was measured before and watch the drop.
      const rest = medianSample(state.samples, at);
      if (rpm !== undefined && rpm >= RUNNING_RPM) {
        // It already ran, so the start was not seen and is not rated.
        return { ...start('charging', at), rest, cranking: undefined };
      }
      return {
        ...start('start', at),
        rest,
        cranking: sample,
        samples: sample ? [sample] : [],
      };
    }

    case 'start': {
      if (rpm === 0) return start('rest', at);
      if (rpm !== undefined && rpm >= RUNNING_RPM) {
        const values = state.samples.map(({ value }) => value);
        const lowest =
          values.length === 0 ? undefined : { at, value: Math.min(...values) };
        return { ...start('charging', at), rest: state.rest, cranking: lowest };
      }
      const samples = sample ? [...state.samples, sample] : state.samples;
      return { ...state, samples };
    }

    case 'charging':
    case 'loaded': {
      if (rpm === 0) return start('rest', at);
      const samples = sample ? [...state.samples, sample] : state.samples;
      return { ...state, samples };
    }
  }
}

/** True once the phase has lasted long enough for its value to count. */
export function isSettled(state: BatteryCheckState, now: number): boolean {
  return state.phaseStartedAt !== undefined && now - state.phaseStartedAt >= SETTLE_MS;
}

/** The value the current phase would report, while it is still running. */
export function currentValue(state: BatteryCheckState, now: number): Sample | undefined {
  if (state.phase === 'rest') return medianSample(state.samples, now);
  return medianSample(state.samples, now);
}

/** Finishes the charging phase once the engine idled long enough. */
export function toLoaded(state: BatteryCheckState, at: number): BatteryCheckState {
  if (state.phase !== 'charging' || !isSettled(state, at)) return state;
  return {
    ...start('loaded', at),
    rest: state.rest,
    cranking: state.cranking,
    charging: medianSample(state.samples, at),
  };
}

/** Finishes the check once the consumers were on long enough. */
export function toDone(state: BatteryCheckState, at: number): BatteryCheckState {
  if (state.phase !== 'loaded' || !isSettled(state, at)) return state;
  return {
    ...state,
    phase: 'done',
    loaded: medianSample(state.samples, at),
  };
}

export function restRating(volts: number): CheckRating {
  if (volts >= 12.4) return 'good';
  return volts >= 12.1 ? 'weak' : 'bad';
}

export function crankingRating(volts: number): CheckRating {
  if (volts >= 9.6) return 'good';
  return volts >= 9.0 ? 'weak' : 'bad';
}

export function chargingRating(volts: number): CheckRating {
  if (volts > 14.8) return 'bad';
  if (volts >= 13.5) return 'good';
  return volts >= 12.5 ? 'weak' : 'bad';
}

export function loadedRating(volts: number): CheckRating {
  if (volts >= 13.2) return 'good';
  return volts >= 12.6 ? 'weak' : 'bad';
}
