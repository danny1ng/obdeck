import { maxLength, required, schema, validate } from '@angular/forms/signals';
import {
  customerInput,
  vehicleInput,
  type Customer,
  type CustomerInput,
  type Vehicle,
  type VehicleInput,
} from '@obdeck/contracts';

/* Text inputs hold strings, records hold numbers and null. These functions translate. */

export interface CustomerModel {
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  readonly note: string;
}

export interface VehicleModel {
  readonly make: string;
  readonly model: string;
  readonly engine: string;
  readonly year: string;
  readonly plate: string;
  readonly vin: string;
}

export const customerModel = (customer?: Customer): CustomerModel => ({
  name: customer?.name ?? '',
  phone: customer?.phone ?? '',
  email: customer?.email ?? '',
  note: customer?.note ?? '',
});

export const vehicleModel = (vehicle?: Vehicle): VehicleModel => ({
  make: vehicle?.make ?? '',
  model: vehicle?.model ?? '',
  engine: vehicle?.engine ?? '',
  year: vehicle?.year?.toString() ?? '',
  plate: vehicle?.plate ?? '',
  vin: vehicle?.vin ?? '',
});

const orNull = (text: string) => (text.trim() === '' ? null : text.trim());

export const toCustomerInput = (model: CustomerModel): CustomerInput => ({
  name: model.name.trim(),
  phone: orNull(model.phone),
  email: orNull(model.email),
  note: orNull(model.note),
});

export const toVehicleInput = (
  model: VehicleModel,
): Omit<VehicleInput, 'customerId'> => ({
  make: model.make.trim(),
  model: orNull(model.model),
  engine: orNull(model.engine),
  year: orNull(model.year) === null ? null : Number(model.year),
  plate: orNull(model.plate),
  vin: orNull(model.vin),
});

/* The contracts decide what is valid, so the browser and the API cannot disagree. */

export const customerRules = schema<CustomerModel>((path) => {
  maxLength(path.name, 200);
  maxLength(path.phone, 50);
  maxLength(path.note, 5_000);
  validate(path.email, ({ value }) =>
    customerInput.shape.email.safeParse(orNull(value())).success
      ? undefined
      : { kind: 'email' },
  );
});

export const vehicleRules = schema<VehicleModel>((path) => {
  required(path.make);
  maxLength(path.make, 100);
  maxLength(path.model, 100);
  maxLength(path.engine, 100);
  maxLength(path.plate, 20);
  validate(path.year, ({ value }) => {
    const text = orNull(value());
    return vehicleInput.shape.year.safeParse(text === null ? null : Number(text)).success
      ? undefined
      : { kind: 'year' };
  });
  validate(path.vin, ({ value }) =>
    vehicleInput.shape.vin.safeParse(orNull(value())).success
      ? undefined
      : { kind: 'vin' },
  );
});
