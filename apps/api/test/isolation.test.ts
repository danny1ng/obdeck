import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { Database } from '../src/db/database';
import { customers } from '../src/db/schema';
import { inspectionOf, signIn, startApp } from './support';

let app: NestExpressApplication;

beforeAll(async () => {
  app = await startApp();
});

afterAll(async () => {
  await app.close();
});

describe('isolation between workshops', () => {
  it('hides records of other workshops from every request', async () => {
    const mine = await signIn(app);
    const other = await signIn(app);
    const vehicle = await other.addVehicle();
    const inspectionId = randomUUID();
    await other.agent
      .put(`/api/inspections/${inspectionId}`)
      .send(inspectionOf(vehicle.id))
      .expect(201);

    for (const path of [
      `/api/customers/${vehicle.customerId}`,
      `/api/vehicles/${vehicle.id}`,
      `/api/inspections/${inspectionId}`,
    ]) {
      await mine.agent.get(path).expect(404);
      await mine.agent.delete(path).expect(404);
      await other.agent.get(path).expect(200);
    }
    for (const path of [
      '/api/customers',
      '/api/vehicles',
      '/api/vehicles?search=opel',
      '/api/inspections',
    ]) {
      expect((await mine.agent.get(path).expect(200)).body).toEqual({
        items: [],
        total: 0,
      });
    }
    await mine.agent
      .put(`/api/customers/${vehicle.customerId}`)
      .send({ name: 'Taken over' })
      .expect(404);
  });

  it('does not link to records of other workshops', async () => {
    const mine = await signIn(app);
    const other = await signIn(app);
    const foreign = await other.addVehicle();
    const response = await mine.agent
      .post('/api/vehicles')
      .send({ customerId: foreign.customerId, make: 'Opel' })
      .expect(422);
    expect(response.body).toMatchObject({ code: 'unknown_reference' });
    await mine.agent
      .put(`/api/inspections/${randomUUID()}`)
      .send(inspectionOf(foreign.id))
      .expect(422);
  });

  it('keeps the same inspection id of two workshops apart', async () => {
    const id = randomUUID();
    for (const complaint of ['first', 'second']) {
      const { agent, addVehicle } = await signIn(app);
      const vehicle = await addVehicle();
      await agent
        .put(`/api/inspections/${id}`)
        .send(inspectionOf(vehicle.id, { complaint }))
        .expect(201);
      const { body } = await agent.get(`/api/inspections/${id}`).expect(200);
      expect(body.complaint).toBe(complaint);
    }
  });

  it('is enforced by the database when the code forgets to filter', async () => {
    const { addCustomer } = await signIn(app);
    await addCustomer();
    const database = app.get(Database);
    expect(await database.accounts.select().from(customers)).toEqual([]);
    await expect(
      database.accounts.insert(customers).values({ workshopId: randomUUID(), name: 'X' }),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
  });

  it('covers every table that belongs to a workshop', async () => {
    const client = new pg.Client(inject('ownerUrl'));
    await client.connect();
    const { rows } = await client.query<{ name: string }>(`
      SELECT c.relname AS name
      FROM pg_class c
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'workshop_id'
      WHERE c.relkind = 'r' AND NOT c.relrowsecurity
      ORDER BY 1`);
    const role = await client.query(
      `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'obdeck_app'`,
    );
    await client.end();
    // Read before the workshop is known, see schema.ts.
    expect(rows.map(({ name }) => name)).toEqual(['report_shares', 'sessions', 'users']);
    expect(role.rows).toEqual([{ rolsuper: false, rolbypassrls: false }]);
  });
});
