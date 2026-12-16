import { Component, computed, inject, signal } from '@angular/core';
import {
  apply,
  form,
  FormRoot,
  required,
  type TreeValidationResult,
} from '@angular/forms/signals';
import { Router } from '@angular/router';
import type { Customer } from '@obdeck/contracts';
import { Api } from '../api/api';
import { ApiError } from '../api/api-error';
import { customerList } from '../api/lists';
import { injectTranslate } from '../i18n/i18n';
import { Drafts } from '../inspection/drafts';
import { Button } from '../ui/button';
import { CustomerFields, VehicleFields } from './record-fields';
import {
  customerModel,
  customerRules,
  toCustomerInput,
  toVehicleInput,
  vehicleModel,
  vehicleRules,
} from './record-forms';
import { VehicleSearch } from './vehicle-search';
import { WorkshopHeader } from './workshop-header';

/** Finds or adds the vehicle and starts its inspection. */
@Component({
  selector: 'app-new-inspection',
  imports: [
    Button,
    CustomerFields,
    FormRoot,
    VehicleFields,
    VehicleSearch,
    WorkshopHeader,
  ],
  templateUrl: './new-inspection.html',
})
export class NewInspection {
  readonly #api = inject(Api);
  readonly #drafts = inject(Drafts);
  readonly #router = inject(Router);
  protected readonly t = injectTranslate();

  protected readonly isAdding = signal(false);
  protected readonly isStarting = signal(false);
  protected readonly hasFailed = signal(false);
  /** Chosen instead of entering a new customer. */
  protected readonly knownCustomer = signal<Customer | undefined>(undefined);
  /** Added by an attempt that failed later, so a second one does not add it again. */
  #addedVehicle: string | undefined;

  protected readonly record = form(
    signal({ customer: customerModel(), vehicle: vehicleModel() }),
    (path) => {
      apply(path.customer, customerRules);
      required(path.customer.name, { when: () => !this.knownCustomer() });
      apply(path.vehicle, vehicleRules);
    },
    { submission: { action: () => this.#add() } },
  );

  readonly #matches = customerList(() => {
    const search = this.record.customer.name().value().trim();
    return search.length < 2 || this.knownCustomer() ? undefined : { search, limit: 3 };
  });
  protected readonly suggestions = computed(() =>
    this.#matches.hasValue() ? this.#matches.value().items : [],
  );

  protected async start(vehicleId: string): Promise<void> {
    if (this.isStarting()) return;
    this.isStarting.set(true);
    this.hasFailed.set(false);
    try {
      const id = await this.#drafts.start(vehicleId);
      await this.#router.navigate(['/workshop/inspections', id, 'intake']);
    } catch {
      this.hasFailed.set(true);
    } finally {
      this.isStarting.set(false);
    }
  }

  async #add(): Promise<TreeValidationResult> {
    this.hasFailed.set(false);
    const { customer, vehicle } = this.record().value();
    const known = this.knownCustomer();
    try {
      this.#addedVehicle ??= (
        await this.#api.addVehicle({
          ...toVehicleInput(vehicle),
          ...(known ? { customerId: known.id } : { customer: toCustomerInput(customer) }),
        })
      ).id;
    } catch (error) {
      if (error instanceof ApiError && error.problem?.code === 'vin_taken') {
        return { kind: 'vinTaken', fieldTree: this.record.vehicle.vin };
      }
      this.hasFailed.set(true);
      return undefined;
    }
    await this.start(this.#addedVehicle);
    return undefined;
  }
}
