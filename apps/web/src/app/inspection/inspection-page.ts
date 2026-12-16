import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  resource,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiError } from '../api/api-error';
import { vehicleResource } from '../api/lists';
import { injectTranslate } from '../i18n/i18n';
import { SessionStore } from '../session/session-store';
import { Button } from '../ui/button';
import { LoadFailed } from '../ui/load-failed';
import { vehicleName } from '../workshop/vehicle-name';
import { Drafts } from './drafts';
import { BatteryStep } from './battery-step';
import { CodesStep } from './codes-step';
import { IntakeStep } from './intake-step';
import { LiveStep } from './live-step';
import { mergeMeasurements, takeMeasurements } from './measurements';
import { ResultStep } from './result-step';
import { SaveState } from './save-state';

const STEPS = ['intake', 'live', 'battery', 'codes', 'result'] as const;
type Step = (typeof STEPS)[number];

/** One visit, step by step. Shows nothing about other customers. */
@Component({
  selector: 'app-inspection-page',
  imports: [
    BatteryStep,
    Button,
    CodesStep,
    IntakeStep,
    LiveStep,
    LoadFailed,
    ResultStep,
    RouterLink,
    SaveState,
  ],
  host: { class: 'flex min-h-dvh flex-col' },
  templateUrl: './inspection-page.html',
})
export class InspectionPage {
  /** From the path. */
  readonly id = input.required<string>();
  /** From the path. */
  readonly step = input.required({
    transform: (value: string): Step => STEPS.find((step) => step === value) ?? 'intake',
  });

  readonly #drafts = inject(Drafts);
  readonly #router = inject(Router);
  readonly #session = inject(SessionStore);
  protected readonly t = injectTranslate();

  protected readonly steps = computed(() =>
    STEPS.map((name, index) => ({
      name,
      number: index + 1,
      label: this.t(`inspection.${name}`),
    })),
  );

  protected readonly source = resource({
    params: () => this.id(),
    loader: ({ params }) => this.#drafts.open(params),
  });
  protected readonly draft = computed(() =>
    this.source.hasValue() ? this.source.value() : undefined,
  );
  protected readonly isMissing = computed(() => {
    const error = this.source.error();
    return error instanceof ApiError && error.status === 404;
  });
  readonly #vehicleSource = vehicleResource(() => this.draft()?.content().vehicleId);
  protected readonly vehicle = computed(() =>
    this.#vehicleSource.hasValue() ? this.#vehicleSource.value() : undefined,
  );
  protected readonly title = computed(() => {
    const vehicle = this.vehicle();
    return vehicle ? vehicleName(vehicle) : '';
  });
  protected readonly isCompleted = computed(
    () => this.draft()?.content().status === 'completed',
  );

  protected readonly isConnected = computed(() => {
    const { status } = this.#session.session();
    return status === 'live' || status === 'no-vehicle';
  });
  /** Outcome of "Save readings", until another step is opened. */
  protected readonly savedCount = linkedSignal<Step, number | undefined>({
    source: this.step,
    computation: () => undefined,
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      void this.#session.leave();
      this.#drafts.close(this.id());
    });
  }

  protected async next(): Promise<void> {
    const index = STEPS.indexOf(this.step());
    const following = STEPS[index + 1];
    if (following) {
      await this.#router.navigate(['/workshop/inspections', this.id(), following]);
    }
  }

  protected reloadVehicle(): void {
    this.#vehicleSource.reload();
  }

  protected saveReadings(): void {
    const draft = this.draft();
    if (!draft) return;
    const taken = takeMeasurements({
      session: this.#session.session(),
      battery: this.#session.battery(),
      now: this.#session.now(),
      clock: Date.now(),
      source: this.#session.mode() === 'adapter' ? 'adapter' : 'emulator',
    });
    this.savedCount.set(taken.length);
    if (taken.length === 0) return;
    draft.change({
      measurements: mergeMeasurements(draft.content().measurements, taken),
    });
    draft.flush();
  }

  protected setStatus(status: 'draft' | 'completed'): void {
    this.draft()?.change({ status });
    this.draft()?.flush();
  }
}
