import { Component, computed, inject, input, signal } from '@angular/core';
import {
  apply,
  form,
  FormRoot,
  required,
  type TreeValidationResult,
} from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api/api';
import { ApiError } from '../api/api-error';
import { customerResource, inspectionList, vehicleResource } from '../api/lists';
import { I18n } from '../i18n/i18n';
import { Drafts } from '../inspection/drafts';
import { measurementText } from '../inspection/measurement-text';
import { Button } from '../ui/button';
import { LoadFailed } from '../ui/load-failed';
import { BatteryHistory } from './battery-history';
import { InspectionState } from './inspection-state';
import { CustomerFields, VehicleFields } from './record-fields';
import {
  customerModel,
  customerRules,
  toCustomerInput,
  toVehicleInput,
  vehicleModel,
  vehicleRules,
} from './record-forms';
import { vehicleName } from './vehicle-name';
import { WorkshopHeader } from './workshop-header';

/** Everything known about one vehicle. */
@Component({
  selector: 'app-vehicle-page',
  imports: [
    BatteryHistory,
    Button,
    CustomerFields,
    FormRoot,
    InspectionState,
    LoadFailed,
    RouterLink,
    VehicleFields,
    WorkshopHeader,
  ],
  templateUrl: './vehicle-page.html',
})
export class VehiclePage {
  /** From the path. */
  readonly id = input.required<string>();

  readonly #api = inject(Api);
  readonly #drafts = inject(Drafts);
  readonly #router = inject(Router);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.translate;

  protected readonly vehicleSource = vehicleResource(() => this.id());
  protected readonly vehicle = computed(() =>
    this.vehicleSource.hasValue() ? this.vehicleSource.value() : undefined,
  );
  protected readonly customerSource = customerResource(() => this.vehicle()?.customerId);
  protected readonly customer = computed(() =>
    this.customerSource.hasValue() ? this.customerSource.value() : undefined,
  );
  protected readonly inspectionSource = inspectionList(() => ({
    vehicleId: this.id(),
    limit: 100,
  }));

  protected readonly title = computed(() => {
    const vehicle = this.vehicle();
    return vehicle && vehicleName(vehicle);
  });
  protected readonly facts = computed(() => {
    const vehicle = this.vehicle();
    if (!vehicle) return [];
    return (['plate', 'engine', 'year', 'vin'] as const)
      .map((key) => ({ label: this.t(`vehicle.${key}`), value: vehicle[key] }))
      .filter(({ value }) => value !== null);
  });
  protected readonly inspections = computed(() => {
    if (!this.inspectionSource.hasValue()) return undefined;
    return this.inspectionSource.value().items.map((item) => ({
      ...item,
      readings: (['battery', 'alternator'] as const).flatMap((signal) => {
        const found = item.measurements.find((entry) => entry.signal === signal);
        if (!found) return [];
        const value = measurementText(found, this.i18n);
        return [{ signal, label: this.t(`power.${signal}`), value }];
      }),
    }));
  });
  readonly #batteryValues = computed(() =>
    (this.inspections() ?? [])
      .flatMap(({ measurements }) =>
        measurements.filter(({ signal }) => signal === 'battery'),
      )
      .toSorted((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt)),
  );
  /** A single value is no history. More than eight would not be readable. */
  protected readonly batteryHistory = computed(() =>
    this.#batteryValues().length < 2 ? [] : this.#batteryValues().slice(-8),
  );
  protected readonly isSimulated = computed(() =>
    this.batteryHistory().some(({ source }) => source === 'emulator'),
  );

  protected readonly hasFailed = signal(false);
  protected readonly isEditing = signal(false);
  readonly #model = signal({ customer: customerModel(), vehicle: vehicleModel() });
  protected readonly record = form(
    this.#model,
    (path) => {
      apply(path.customer, customerRules);
      required(path.customer.name);
      apply(path.vehicle, vehicleRules);
    },
    { submission: { action: () => this.#save() } },
  );

  protected isMissing(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'status' in error &&
      error.status === 404
    );
  }

  protected edit(): void {
    const customer = this.customer();
    const vehicle = this.vehicle();
    if (!customer || !vehicle) return;
    this.record().reset({
      customer: customerModel(customer),
      vehicle: vehicleModel(vehicle),
    });
    this.hasFailed.set(false);
    this.isEditing.set(true);
  }

  protected async start(): Promise<void> {
    this.hasFailed.set(false);
    try {
      const id = await this.#drafts.start(this.id());
      await this.#router.navigate(['/workshop/inspections', id, 'intake']);
    } catch {
      this.hasFailed.set(true);
    }
  }

  async #save(): Promise<TreeValidationResult> {
    const { customer, vehicle } = this.record().value();
    const customerId = this.customer()!.id;
    this.hasFailed.set(false);
    try {
      await this.#api.updateVehicle(this.id(), {
        ...toVehicleInput(vehicle),
        customerId,
      });
      await this.#api.updateCustomer(customerId, toCustomerInput(customer));
    } catch (error) {
      if (error instanceof ApiError && error.problem?.code === 'vin_taken') {
        return { kind: 'vinTaken', fieldTree: this.record.vehicle.vin };
      }
      this.hasFailed.set(true);
      return undefined;
    }
    this.vehicleSource.reload();
    this.customerSource.reload();
    this.isEditing.set(false);
    return undefined;
  }
}
