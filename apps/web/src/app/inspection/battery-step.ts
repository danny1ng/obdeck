import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Measurement } from '@obdeck/contracts';
import { I18n } from '../i18n/i18n';
import { SessionStore } from '../session/session-store';
import { Button } from '../ui/button';
import {
  chargingRating,
  crankingRating,
  currentValue,
  INITIAL_CHECK,
  isSettled,
  loadedRating,
  restRating,
  toDone,
  toLoaded,
  updateCheck,
  type BatteryCheckState,
  type CheckPhase,
  type CheckRating,
  type Sample,
} from './battery-check';
import type { Draft } from './draft';
import { mergeMeasurements } from './measurements';

type CardState = 'done' | 'active' | 'pending';

interface CheckCard {
  readonly id: CheckPhase;
  readonly label: string;
  readonly hint: string;
  readonly state: CardState;
  readonly value: string | undefined;
  readonly rating: CheckRating;
  readonly ratingText: string | undefined;
}

const RATERS: Readonly<
  Record<'rest' | 'start' | 'charging' | 'loaded', (v: number) => CheckRating>
> = {
  rest: restRating,
  start: crankingRating,
  charging: chargingRating,
  loaded: loadedRating,
};

/** Guides the technician through a battery check and saves the four values. */
@Component({
  selector: 'app-battery-step',
  imports: [Button, RouterLink],
  host: { class: 'mx-auto block w-full max-w-4xl space-y-8 px-4 py-8 lg:px-8' },
  templateUrl: './battery-step.html',
})
export class BatteryStep {
  readonly draft = input.required<Draft>();
  readonly id = input.required<string>();

  protected readonly store = inject(SessionStore);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.translate;
  protected readonly check = signal<BatteryCheckState>(INITIAL_CHECK);
  /** True after the four values were written to the inspection. */
  protected readonly saved = signal(false);

  protected readonly isDemo = computed(() => this.store.mode() === 'demo');
  protected readonly readOnly = computed(
    () => this.draft().content().status === 'completed',
  );
  protected readonly isConnected = computed(() => {
    const status = this.store.session().status;
    return status === 'live' || status === 'no-vehicle';
  });
  protected readonly settled = computed(() => {
    const state = this.check();
    return isSettled(state, this.store.now());
  });
  protected readonly cards = computed((): readonly CheckCard[] => {
    const state = this.check();
    const now = this.store.now();
    const live = (phase: CheckPhase) =>
      state.phase === phase ? currentValue(state, now) : undefined;
    const lowest = (samples: readonly Sample[]) =>
      samples.length === 0
        ? undefined
        : { at: now, value: Math.min(...samples.map(({ value }) => value)) };

    const phaseOf = (id: CheckPhase, result: Sample | undefined): CardState => {
      if (result) return 'done';
      if (state.phase === id) return 'active';
      if (state.phase === 'done') return 'done';
      const order: CheckPhase[] = ['rest', 'start', 'charging', 'loaded', 'done'];
      return order.indexOf(state.phase) > order.indexOf(id) ? 'done' : 'pending';
    };
    const card = (
      id: 'rest' | 'start' | 'charging' | 'loaded',
      result: Sample | undefined,
      liveResult: Sample | undefined,
    ): CheckCard => {
      const phase = phaseOf(id, id === 'rest' ? result : result);
      const sample = result ?? liveResult;
      const rating =
        sample === undefined || (id !== 'rest' && phase === 'active' && !this.settled())
          ? 'unknown'
          : RATERS[id](sample.value);
      return {
        id,
        label: this.t(`batteryCheck.${id}`),
        hint: this.t(`batteryCheck.${id}Hint`),
        state: phase === 'active' && result ? 'done' : phase,
        value: sample === undefined ? undefined : this.#i18n.formatVoltage(sample.value),
        rating,
        ratingText:
          rating === 'unknown' ? undefined : this.t(`batteryCheck.rating.${rating}`),
      };
    };

    return [
      card('rest', state.rest, live('rest')),
      card('start', state.cranking, lowest(state.samples)),
      card('charging', state.charging, live('charging')),
      card('loaded', state.loaded, live('loaded')),
    ];
  });

  protected readonly canAdvance = computed(
    () => this.check().phase === 'charging' && this.settled() && !this.readOnly(),
  );
  protected readonly canSave = computed(
    () => this.check().phase === 'loaded' && this.settled() && !this.readOnly(),
  );
  protected readonly hasResult = computed(() => this.check().phase === 'done');

  constructor() {
    this.store.focusOnVoltage(true);
    effect(() => {
      const now = this.store.now();
      const { readings } = this.store.session();
      this.check.update((state) =>
        updateCheck(state, {
          at: now,
          rpm: readings.rpm?.value,
          voltage: readings.voltage?.value,
        }),
      );
    });
    inject(DestroyRef).onDestroy(() => this.store.focusOnVoltage(false));
  }

  protected advance(): void {
    this.check.update((state) => toLoaded(state, this.store.now()));
  }

  protected finish(): void {
    const now = this.store.now();
    const done = toDone(this.check(), now);
    this.check.set(done);
    if (done.phase !== 'done' || !done.loaded) return;
    const clock = Date.now();
    const source = this.store.mode() === 'adapter' ? 'adapter' : 'emulator';
    const takenAt = (sample: Sample) => new Date(clock - (now - sample.at)).toISOString();
    const items: Measurement[] = [];
    const add = (signal: Measurement['signal'], sample: Sample | undefined) => {
      if (sample) {
        items.push({
          signal,
          value: Math.round(sample.value * 100) / 100,
          takenAt: takenAt(sample),
          source,
        });
      }
    };
    add('battery', done.rest);
    add('cranking', done.cranking);
    add('alternator', done.charging);
    add('alternatorLoaded', done.loaded);
    this.draft().change({
      measurements: mergeMeasurements(this.draft().content().measurements, items),
    });
    this.draft().flush();
    this.saved.set(true);
  }

  protected restart(): void {
    this.saved.set(false);
    this.check.set(INITIAL_CHECK);
    if (this.isDemo()) {
      this.store.setEngine(false);
      this.store.setConsumers(false);
    }
  }
}
