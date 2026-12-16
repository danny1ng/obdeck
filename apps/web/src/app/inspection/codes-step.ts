import { Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Vehicle } from '@obdeck/contracts';
import { READINESS_MONITORS, type SignalId } from '@obdeck/obd-core';
import type { CarId } from '@obdeck/elm-emulator';
import { Api } from '../api/api';
import { formatReading } from '../dashboard/format';
import { I18n, type MessageKey } from '../i18n/i18n';
import { SessionStore } from '../session/session-store';
import { Button } from '../ui/button';
import { codeDescription, codeSystem } from './diagnosis-labels';
import { toDiagnosisRecord } from './diagnosis-record';
import type { Draft } from './draft';

interface CodeRow {
  readonly code: string;
  readonly system: string;
  readonly description: string | undefined;
}

interface CodeList {
  readonly key: 'stored' | 'pending' | 'permanent';
  readonly label: string;
  readonly rows: readonly CodeRow[] | undefined;
  readonly none: boolean;
  readonly unsupported: boolean;
}

interface FreezeRow {
  readonly label: string;
  readonly text: string;
}

const FREEZE_SIGNALS: readonly SignalId[] = [
  'rpm',
  'speed',
  'load',
  'throttle',
  'map',
  'maf',
  'stft1',
  'ltft1',
  'coolant',
];

const DEMO_CARS: readonly { readonly id: CarId; readonly label: MessageKey }[] = [
  { id: 'healthy', label: 'demoCars.healthy' },
  { id: 'misfire', label: 'demoCars.misfire' },
  { id: 'weakBattery', label: 'demoCars.weakBattery' },
];

function monitorKnown(id: string): boolean {
  return (READINESS_MONITORS as readonly string[]).includes(id);
}

/** Reads stored trouble codes, the freeze frame, readiness and the VIN from the car. */
@Component({
  selector: 'app-codes-step',
  imports: [Button, RouterLink],
  host: { class: 'mx-auto block w-full max-w-5xl space-y-8 px-4 py-8 lg:px-8' },
  templateUrl: './codes-step.html',
})
export class CodesStep {
  readonly draft = input.required<Draft>();
  readonly id = input.required<string>();
  readonly vehicle = input<Vehicle>();
  readonly vehicleChanged = output<void>();

  protected readonly store = inject(SessionStore);
  readonly #api = inject(Api);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.translate;
  protected readonly demoCars = DEMO_CARS;

  protected readonly reading = signal(false);
  protected readonly error = signal<MessageKey | undefined>(undefined);
  protected readonly readOnly = computed(
    () => this.draft().content().status === 'completed',
  );
  protected readonly isDemo = computed(() => this.store.mode() === 'demo');
  protected readonly isConnected = computed(() => this.store.session().status === 'live');
  protected readonly record = computed(() => this.draft().content().diagnosis);

  protected readonly lists = computed((): readonly CodeList[] => {
    const record = this.record();
    if (!record) return [];
    return (['stored', 'pending', 'permanent'] as const).map((key) => {
      const codes = record[key];
      return {
        key,
        label: this.t(`diagnosis.${key}`),
        rows:
          codes === null
            ? undefined
            : codes.map((code) => {
                const description = codeDescription(code);
                return {
                  code,
                  system: this.t(codeSystem(code)),
                  description: description ? this.t(description) : undefined,
                };
              }),
        none: codes !== null && codes.length === 0,
        unsupported: codes === null,
      };
    });
  });

  protected readonly freezeRows = computed((): readonly FreezeRow[] => {
    const freeze = this.record()?.freezeFrame;
    if (!freeze) return [];
    return freeze.values
      .toSorted(
        (a, b) => FREEZE_SIGNALS.indexOf(a.signal) - FREEZE_SIGNALS.indexOf(b.signal),
      )
      .map(({ signal, value }) => ({
        label: this.t(`signals.${signal}`),
        text: `${formatReading(signal, value, this.#i18n.language())} ${this.t(`units.${signal}`)}`,
      }));
  });

  protected readonly monitors = computed(() =>
    (this.record()?.monitors ?? []).map(({ id, complete }) => ({
      label: monitorKnown(id)
        ? this.t(`monitor.${id as (typeof READINESS_MONITORS)[number]}`)
        : id,
      complete,
    })),
  );

  protected readonly vinInfo = computed(() => {
    const record = this.record();
    if (!record) return undefined;
    if (record.vin === null) {
      return { kind: 'missing' as const, text: this.t('diagnosis.vinMissing') };
    }
    const known = this.vehicle()?.vin;
    if (known !== undefined && known !== null) {
      return known === record.vin
        ? {
            kind: 'match' as const,
            text: `${this.t('diagnosis.vinMatches')} (${record.vin})`,
          }
        : {
            kind: 'differ' as const,
            text: this.t('diagnosis.vinDiffers', { vin: record.vin }),
          };
    }
    return { kind: 'unknown' as const, text: record.vin };
  });
  protected readonly canTakeVin = computed(
    () =>
      this.vinInfo()?.kind === 'unknown' &&
      this.vehicle() !== undefined &&
      !this.readOnly(),
  );

  async read(): Promise<void> {
    if (!this.isConnected()) {
      this.error.set('diagnosis.noConnection');
      return;
    }
    this.reading.set(true);
    this.error.set(undefined);
    try {
      const diagnosis = await this.store.readDiagnosis();
      const record = toDiagnosisRecord(
        diagnosis,
        this.store.mode() === 'adapter' ? 'adapter' : 'emulator',
        new Date().toISOString(),
      );
      this.draft().change({ diagnosis: record });
      this.draft().flush();
    } catch {
      this.error.set('diagnosis.failed');
    } finally {
      this.reading.set(false);
    }
  }

  async takeVin(): Promise<void> {
    const vehicle = this.vehicle();
    const vin = this.record()?.vin;
    if (!vehicle || !vin) return;
    try {
      await this.#api.updateVehicle(vehicle.id, {
        customerId: vehicle.customerId,
        vin,
        plate: vehicle.plate,
        make: vehicle.make,
        model: vehicle.model,
        year: vehicle.year,
        engine: vehicle.engine,
      });
      this.vehicleChanged.emit();
    } catch {
      this.error.set('diagnosis.failed');
    }
  }

  protected formatDate(iso: string): string {
    return this.#i18n.formatDateTime(iso);
  }
}
