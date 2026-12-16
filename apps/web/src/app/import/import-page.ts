import { Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { Diagnosis, InspectionInput, Measurement, Vehicle } from '@obdeck/contracts';
import { Api } from '../api/api';
import { vehicleResource } from '../api/lists';
import { formatReading } from '../dashboard/format';
import { I18n } from '../i18n/i18n';
import { codeDescription } from '../inspection/diagnosis-labels';
import { VOLTAGE_SIGNALS } from '../inspection/measurement-text';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { VehicleSearch } from '../workshop/vehicle-search';
import { vehicleName } from '../workshop/vehicle-name';
import { WorkshopHeader } from '../workshop/workshop-header';
import {
  parseReport,
  type CodeList,
  type ImportedCode,
  type ImportedValue,
  type ImportSignal,
  type ParsedReport,
} from './parse-report';

@Component({
  selector: 'app-import-page',
  imports: [Button, Input, VehicleSearch, WorkshopHeader],
  host: { class: 'flex min-h-dvh flex-col' },
  templateUrl: './import-page.html',
})
export class ImportPage {
  /** Set when the page was opened from a vehicle page. */
  readonly vehicleId = input<string>();

  readonly #api = inject(Api);
  readonly #router = inject(Router);
  readonly #i18n = inject(I18n);
  protected readonly t = this.#i18n.translate;
  protected readonly name = vehicleName;

  /** Chosen on this page; wins over the vehicle from the link. */
  protected readonly picked = signal<Vehicle | undefined>(undefined);
  protected readonly isChoosing = signal(false);
  readonly #linked = vehicleResource(() => this.vehicleId());
  protected readonly vehicle = computed(() => {
    const picked = this.picked();
    if (picked || !this.vehicleId() || this.isChoosing()) return picked;
    return this.#linked.hasValue() ? this.#linked.value() : undefined;
  });

  protected readonly text = signal('');
  protected readonly report = signal<ParsedReport | undefined>(undefined);
  protected readonly selectedValues = signal<ReadonlySet<number>>(new Set());
  protected readonly selectedCodes = signal<ReadonlySet<number>>(new Set());
  protected readonly selectedVin = signal(true);
  protected readonly failure = signal<
    'chooseVehicleFirst' | 'nothingSelected' | 'failed' | undefined
  >(undefined);
  protected readonly saving = signal(false);

  protected readonly recognized = computed(
    () => (this.report()?.codes.length ?? 0) + (this.report()?.values.length ?? 0),
  );
  protected readonly hasSelection = computed(
    () =>
      this.selectedCodes().size > 0 ||
      this.selectedValues().size > 0 ||
      (this.selectedVin() && this.report()?.vin !== undefined),
  );
  protected readonly vinNote = computed(() => {
    const vin = this.report()?.vin;
    const vehicle = this.vehicle();
    if (!vin || !vehicle) return undefined;
    if (!vehicle.vin) return undefined;
    return vehicle.vin === vin ? 'match' : 'differ';
  });

  protected parse(): void {
    const report = parseReport(this.text());
    this.report.set(report);
    this.selectedValues.set(new Set(report.values.map((_, index) => index)));
    this.selectedCodes.set(new Set(report.codes.map((_, index) => index)));
    this.selectedVin.set(report.vin !== undefined);
    this.failure.set(undefined);
  }

  protected editText(): void {
    this.report.set(undefined);
  }

  protected toggleValue(index: number): void {
    this.#toggle(this.selectedValues, index);
  }

  protected toggleCode(index: number): void {
    this.#toggle(this.selectedCodes, index);
  }

  #toggle(setSignal: typeof this.selectedValues, index: number): void {
    setSignal.update((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  protected valueLabel(signal: ImportSignal): string {
    if (signal === 'battery' || signal === 'alternator') {
      return this.t(`power.${signal}`);
    }
    return this.t(`signals.${signal}`);
  }

  protected valueText({ signal, value }: ImportedValue): string {
    const reading =
      VOLTAGE_SIGNALS.has(signal) || signal === 'battery' || signal === 'alternator'
        ? 'voltage'
        : signal;
    return formatReading(reading, value, this.#i18n.language());
  }

  protected unitText({ signal }: ImportedValue): string {
    return VOLTAGE_SIGNALS.has(signal) || signal === 'battery' || signal === 'alternator'
      ? this.t('units.voltage')
      : this.t(`units.${signal}`);
  }

  protected codeListLabel(list: CodeList): string {
    return this.t(`diagnosis.${list}`);
  }

  protected codeHint({ code, description }: ImportedCode): string {
    if (description) return description;
    const known = codeDescription(code);
    return known ? this.t(known) : '';
  }

  protected dateText(date: string): string {
    return this.#i18n.formatDate(new Date(`${date}T12:00:00`).toISOString());
  }

  protected async save(): Promise<void> {
    const report = this.report();
    const vehicle = this.vehicle();
    if (!vehicle) {
      this.failure.set('chooseVehicleFirst');
      return;
    }
    if (!report || !this.hasSelection()) {
      this.failure.set('nothingSelected');
      return;
    }
    this.failure.set(undefined);
    this.saving.set(true);
    const startedAt = report.date
      ? new Date(`${report.date}T12:00:00`).toISOString()
      : new Date().toISOString();
    const measurements: Measurement[] = report.values
      .filter((_, index) => this.selectedValues().has(index))
      .map(({ signal, value }) => ({
        signal,
        value,
        takenAt: startedAt,
        source: 'imported' as const,
      }));
    const allCodes = report.codes.filter((_, index) => this.selectedCodes().has(index));
    const pickList = (list: CodeList): string[] | null => {
      if (!report.codes.some((code) => code.list === list)) return null;
      return allCodes.filter((code) => code.list === list).map(({ code }) => code);
    };
    const vin = this.selectedVin() ? (report.vin ?? null) : null;
    const diagnosis: Diagnosis | null =
      vin !== null || allCodes.length > 0
        ? {
            readAt: startedAt,
            source: 'imported',
            vin,
            warningLight: null,
            stored: pickList('stored') ?? [],
            pending: pickList('pending'),
            permanent: pickList('permanent'),
            freezeFrame: null,
            monitors: [],
            distanceSinceClearedKm: null,
          }
        : null;
    const id = crypto.randomUUID();
    const input: InspectionInput = {
      vehicleId: vehicle.id,
      status: 'draft',
      startedAt,
      mileageKm: null,
      complaint: null,
      conclusion: null,
      measurements,
      diagnosis,
      baseRevision: 0,
    };
    try {
      await this.#api.saveInspection(id, input);
      await this.#router.navigate(['/workshop/inspections', id, 'result']);
    } catch {
      this.failure.set('failed');
    } finally {
      this.saving.set(false);
    }
  }
}
