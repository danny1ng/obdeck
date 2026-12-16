import { Component, input } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import { injectTranslate } from '../i18n/i18n';
import { TextField } from '../ui/text-field';
import type { CustomerModel, VehicleModel } from './record-forms';

@Component({
  selector: 'app-customer-fields',
  imports: [TextField],
  host: { class: 'grid gap-5 sm:grid-cols-2' },
  template: `
    <app-text-field
      class="sm:col-span-2"
      [label]="t('customer.name')"
      [field]="fields().name"
    />
    <app-text-field [label]="t('customer.phone')" [field]="fields().phone" type="tel" />
    <app-text-field
      [label]="t('customer.email')"
      [field]="fields().email"
      inputMode="email"
    />
  `,
})
export class CustomerFields {
  readonly fields = input.required<FieldTree<CustomerModel>>();
  protected readonly t = injectTranslate();
}

@Component({
  selector: 'app-vehicle-fields',
  imports: [TextField],
  host: { class: 'grid gap-5 sm:grid-cols-2' },
  template: `
    <app-text-field [label]="t('vehicle.make')" [field]="fields().make" />
    <app-text-field [label]="t('vehicle.model')" [field]="fields().model" />
    <app-text-field
      [label]="t('vehicle.engine')"
      [field]="fields().engine"
      [placeholder]="t('vehicle.engineHint')"
    />
    <app-text-field
      [label]="t('vehicle.year')"
      [field]="fields().year"
      inputMode="numeric"
    />
    <app-text-field [label]="t('vehicle.plate')" [field]="fields().plate" />
    <app-text-field [label]="t('vehicle.vin')" [field]="fields().vin" />
  `,
})
export class VehicleFields {
  readonly fields = input.required<FieldTree<VehicleModel>>();
  protected readonly t = injectTranslate();
}
