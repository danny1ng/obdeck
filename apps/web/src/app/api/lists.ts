import { httpResource } from '@angular/common/http';
import {
  customer,
  inspectionSummary,
  pageOf,
  vehicle,
  type Customer,
  type InspectionSummary,
  type Page,
  type Vehicle,
} from '@obdeck/contracts';

const customers = pageOf(customer);
const inspections = pageOf(inspectionSummary);
const vehicles = pageOf(vehicle);

type Query = Readonly<Record<string, string | number>>;

/*
 * Each function must be called in an injection context. The list follows the signals that
 * `query` reads, and nothing is loaded while it returns `undefined`.
 */

export const customerList = (query: () => Query | undefined) =>
  httpResource<Page<Customer>>(
    () => {
      const params = query();
      return params && { url: '/api/customers', params };
    },
    { parse: (value) => customers.parse(value) },
  );

export const vehicleList = (query: () => Query | undefined) =>
  httpResource<Page<Vehicle>>(
    () => {
      const params = query();
      return params && { url: '/api/vehicles', params };
    },
    { parse: (value) => vehicles.parse(value) },
  );

export const inspectionList = (query: () => Query | undefined) =>
  httpResource<Page<InspectionSummary>>(
    () => {
      const params = query();
      return params && { url: '/api/inspections', params };
    },
    { parse: (value) => inspections.parse(value) },
  );

export const vehicleResource = (id: () => string | undefined) =>
  httpResource<Vehicle>(
    () => {
      const current = id();
      return current && `/api/vehicles/${current}`;
    },
    { parse: (value) => vehicle.parse(value) },
  );

export const customerResource = (id: () => string | undefined) =>
  httpResource<Customer>(
    () => {
      const current = id();
      return current && `/api/customers/${current}`;
    },
    { parse: (value) => customer.parse(value) },
  );
