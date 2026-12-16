import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Customer, InspectionInput, Vehicle } from '@obdeck/contracts';
import request from 'supertest';
import { inject } from 'vitest';
import { createApp } from '../src/app';
import { AccountService } from '../src/auth/account.service';
import { loadConfig, type Config } from '../src/config';

export const ORIGIN = 'https://obdeck.test';
export const PASSWORD = 'correct horse battery staple';

export async function startApp(
  overrides: Partial<Config> = {},
): Promise<NestExpressApplication> {
  const config = loadConfig({ DATABASE_URL: inject('appUrl'), WEB_ORIGIN: ORIGIN });
  const app = await createApp({
    ...config,
    authLimit: 10_000,
    logs: false,
    ...overrides,
  });
  await app.init();
  return app;
}

/** A signed-in client of a new workshop. */
export async function signIn(app: NestExpressApplication) {
  const email = `${randomUUID()}@example.com`;
  await app
    .get(AccountService)
    .createUser({ email, password: PASSWORD, workshop: 'Test' });
  const agent = request.agent(app.getHttpServer()).set('Origin', ORIGIN);
  await agent.post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);

  const addCustomer = async (name = 'Anna Beispiel') => {
    const { body } = await agent.post('/api/customers').send({ name }).expect(201);
    return body as Customer;
  };
  const addVehicle = async (customerId?: string) => {
    const owner = customerId ?? (await addCustomer()).id;
    const { body } = await agent
      .post('/api/vehicles')
      .send({ customerId: owner, make: 'Opel' })
      .expect(201);
    return body as Vehicle;
  };
  return { agent, email, addCustomer, addVehicle };
}

export const inspectionOf = (
  vehicleId: string,
  changes: Partial<InspectionInput> = {},
): InspectionInput => ({
  vehicleId,
  status: 'draft',
  startedAt: '2026-12-15T10:00:00.000Z',
  mileageKm: 120_000,
  complaint: 'Starts slowly',
  conclusion: null,
  measurements: [],
  diagnosis: null,
  baseRevision: 0,
  ...changes,
});
