import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import {
  account,
  customer,
  inspection,
  problem,
  reportState,
  shareLink,
  vehicle,
  type Account,
  type Customer,
  type CustomerInput,
  type Inspection,
  type InspectionInput,
  type ReportLanguage,
  type ReportState,
  type ShareLink,
  type LoginInput,
  type NewVehicleInput,
  type Vehicle,
  type VehicleInput,
} from '@obdeck/contracts';
import { firstValueFrom } from 'rxjs';
import { ApiError } from './api-error';

function toApiError(error: HttpErrorResponse): ApiError {
  const { data } = problem.safeParse(error.error);
  return new ApiError(error.status, data);
}

/** Single requests to the API. Lists are loaded with `httpResource`, see lists.ts. */
@Service()
export class Api {
  readonly #http = inject(HttpClient);

  async readAccount(): Promise<Account> {
    return account.parse(await this.#send('GET', '/auth/me'));
  }

  async login(input: LoginInput): Promise<Account> {
    return account.parse(await this.#send('POST', '/auth/login', input));
  }

  async openDemo(): Promise<Account> {
    return account.parse(await this.#send('POST', '/auth/demo'));
  }

  async logout(): Promise<void> {
    await this.#send('POST', '/auth/logout');
  }

  async updateCustomer(id: string, input: CustomerInput): Promise<Customer> {
    return customer.parse(await this.#send('PUT', `/customers/${id}`, input));
  }

  async addVehicle(input: NewVehicleInput): Promise<Vehicle> {
    return vehicle.parse(await this.#send('POST', '/vehicles', input));
  }

  async updateVehicle(id: string, input: VehicleInput): Promise<Vehicle> {
    return vehicle.parse(await this.#send('PUT', `/vehicles/${id}`, input));
  }

  async readInspection(id: string): Promise<Inspection> {
    return inspection.parse(await this.#send('GET', `/inspections/${id}`));
  }

  async saveInspection(id: string, input: InspectionInput): Promise<Inspection> {
    return inspection.parse(await this.#send('PUT', `/inspections/${id}`, input));
  }

  async reportState(id: string): Promise<ReportState> {
    return reportState.parse(await this.#send('GET', `/inspections/${id}/report`));
  }

  async createReport(id: string, language: ReportLanguage): Promise<ReportState> {
    return reportState.parse(
      await this.#send('POST', `/inspections/${id}/report`, { language }),
    );
  }

  async createShare(id: string, days: 7 | 30 | 365): Promise<ShareLink> {
    return shareLink.parse(
      await this.#send('POST', `/inspections/${id}/share`, { days }),
    );
  }

  async revokeShare(id: string): Promise<void> {
    await this.#send('DELETE', `/inspections/${id}/share`);
  }

  async #send(method: string, path: string, body?: object): Promise<unknown> {
    try {
      return await firstValueFrom(this.#http.request(method, `/api${path}`, { body }));
    } catch (error) {
      throw error instanceof HttpErrorResponse ? toApiError(error) : error;
    }
  }
}
