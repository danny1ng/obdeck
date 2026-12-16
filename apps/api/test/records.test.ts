import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  customer,
  inspection,
  inspectionSummary,
  vehicle,
  type Diagnosis,
  type Measurement,
} from '@obdeck/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inspectionOf, ORIGIN, signIn, startApp } from './support';

let app: NestExpressApplication;

const diagnosisFrom = (source: Diagnosis['source']): Diagnosis => ({
  readAt: '2026-12-15T10:06:00.000Z',
  source,
  vin: 'DEM00000000000002',
  warningLight: true,
  stored: ['P0301'],
  pending: [],
  permanent: null,
  freezeFrame: { code: 'P0301', values: [{ signal: 'rpm', value: 1_450 }] },
  monitors: [{ id: 'misfire', complete: true }],
  distanceSinceClearedKm: 63,
});

beforeAll(async () => {
  app = await startApp();
});

afterAll(async () => {
  await app.close();
});

describe('customers', () => {
  it('are created, changed and deleted', async () => {
    const { agent } = await signIn(app);
    const created = await agent
      .post('/api/customers')
      .send({ name: ' Anna Beispiel ', email: 'Anna@Example.com' })
      .expect(201);
    expect(customer.strict().parse(created.body)).toMatchObject({
      name: 'Anna Beispiel',
      email: 'anna@example.com',
      phone: null,
    });
    const path = `/api/customers/${created.body.id}`;
    await agent
      .put(path)
      .send({ name: 'Anna Muster', phone: '030 23125 001' })
      .expect(200);
    expect((await agent.get(path).expect(200)).body).toMatchObject({
      name: 'Anna Muster',
      email: null,
    });
    await agent.delete(path).expect(204);
    await agent.get(path).expect(404);
  });

  it('are listed by name, searched and paged', async () => {
    const { agent, addCustomer } = await signIn(app);
    for (const name of ['Clara', 'Anna 100%', 'Bernd']) await addCustomer(name);
    const names = async (query: string) => {
      const { body } = await agent.get(`/api/customers?${query}`).expect(200);
      return [body.total, ...body.items.map((item: { name: string }) => item.name)];
    };
    expect(await names('')).toEqual([3, 'Anna 100%', 'Bernd', 'Clara']);
    expect(await names('limit=1&offset=1')).toEqual([3, 'Bernd']);
    expect(await names('search=cLA')).toEqual([1, 'Clara']);
    expect(await names('search=%25')).toEqual([1, 'Anna 100%']);
  });

  it('are found and sorted with umlauts', async () => {
    const { agent, addCustomer } = await signIn(app);
    for (const name of ['Zander', 'Özdemir', 'anton', 'Berta']) await addCustomer(name);
    const names = async (query: string) => {
      const { body } = await agent.get('/api/customers').query(query).expect(200);
      return body.items.map((item: { name: string }) => item.name);
    };
    expect(await names('')).toEqual(['anton', 'Berta', 'Özdemir', 'Zander']);
    expect(await names(`search=${encodeURIComponent('özd')}`)).toEqual(['Özdemir']);
  });

  it('take their vehicles and inspections with them', async () => {
    const { agent, addVehicle } = await signIn(app);
    const car = await addVehicle();
    const path = `/api/inspections/${randomUUID()}`;
    await agent.put(path).send(inspectionOf(car.id)).expect(201);
    await agent.delete(`/api/customers/${car.customerId}`).expect(204);
    await agent.get(`/api/vehicles/${car.id}`).expect(404);
    await agent.get(path).expect(404);
  });
});

describe('vehicles', () => {
  it('are created, filtered and changed', async () => {
    const { agent, addCustomer, addVehicle } = await signIn(app);
    const owner = await addCustomer();
    await addVehicle();
    const created = await agent
      .post('/api/vehicles')
      .send({ customerId: owner.id, make: 'VW', vin: 'dem00000000000001', year: 2015 })
      .expect(201);
    expect(vehicle.strict().parse(created.body).vin).toBe('DEM00000000000001');
    for (const query of [`customerId=${owner.id}`, 'vin=DEM00000000000001']) {
      const { body } = await agent.get(`/api/vehicles?${query}`).expect(200);
      expect(body).toEqual({ items: [created.body], total: 1 });
    }
    const changed = await agent
      .put(`/api/vehicles/${created.body.id}`)
      .send({ customerId: owner.id, make: 'VW', model: 'Golf', engine: '1.6 TDI CAYC' })
      .expect(200);
    expect(changed.body).toMatchObject({
      model: 'Golf',
      vin: null,
      engine: '1.6 TDI CAYC',
      customerName: owner.name,
    });
  });

  it('are found by any of their details', async () => {
    const { agent, addCustomer } = await signIn(app);
    const add = async (owner: string, car: object) =>
      agent
        .post('/api/vehicles')
        .send({ customerId: (await addCustomer(owner)).id, ...car })
        .expect(201);
    await add('Jörg Özdemir', { make: 'VW', model: 'Golf', plate: 'B-XX 123' });
    await add('Anna Beispiel', {
      make: 'Opel',
      plate: 'WÜ-A 1',
      vin: 'DEM00000000000003',
    });

    const makes = async (search: string) => {
      const { body } = await agent.get('/api/vehicles').query({ search }).expect(200);
      expect(body.total).toBe(body.items.length);
      return body.items.map(({ make }: { make: string }) => make);
    };
    for (const search of ['bxx123', 'B XX', 'b-xx123', 'golf özdemir', 'VW']) {
      expect([search, ...(await makes(search))]).toEqual([search, 'VW']);
    }
    for (const search of ['wüa1', 'DEM0000', 'anna']) {
      expect([search, ...(await makes(search))]).toEqual([search, 'Opel']);
    }
    expect(await makes('golf anna')).toEqual([]);
    expect(await makes('%')).toEqual([]);
    expect(await makes(' - ')).toEqual([]);
    expect(await makes(' ')).toHaveLength(2);
  });

  it('are added together with a new customer or not at all', async () => {
    const { agent, addVehicle } = await signIn(app);
    await addVehicle();
    const car = {
      make: 'VW',
      vin: 'DEM00000000000004',
      customer: { name: 'Clara Probe', phone: '030 23125 014' },
    };
    const { body } = await agent.post('/api/vehicles').send(car).expect(201);
    expect(vehicle.strict().parse(body).customerName).toBe('Clara Probe');
    const owner = await agent.get(`/api/customers/${body.customerId}`).expect(200);
    expect(owner.body.phone).toBe('030 23125 014');

    const repeated = await agent.post('/api/vehicles').send(car).expect(409);
    expect(repeated.body.code).toBe('vin_taken');
    expect((await agent.get('/api/customers?search=Clara')).body.total).toBe(1);
  });

  it('have a unique VIN within the workshop only', async () => {
    const first = await signIn(app);
    const second = await signIn(app);
    const add = async ({ agent, addCustomer }: typeof first) =>
      agent.post('/api/vehicles').send({
        customerId: (await addCustomer()).id,
        make: 'VW',
        vin: 'DEM00000000000002',
      });
    expect((await add(first)).status).toBe(201);
    const repeated = await add(first);
    expect(repeated.status).toBe(409);
    expect(repeated.body).toMatchObject({ code: 'vin_taken' });
    expect((await add(second)).status).toBe(201);
  });
});

describe('inspections', () => {
  const setup = async () => {
    const { agent, addVehicle } = await signIn(app);
    const car = await addVehicle();
    const path = `/api/inspections/${randomUUID()}`;
    return { agent, car, path, save: (body: object) => agent.put(path).send(body) };
  };

  it('are created once, however often the request is repeated', async () => {
    const { agent, car, save } = await setup();
    const body = inspectionOf(car.id);
    const responses = await Promise.all([save(body), save(body), save(body)]);
    expect(responses.map(({ status }) => status).toSorted((a, b) => a - b)).toEqual([
      200, 200, 201,
    ]);
    for (const response of responses) {
      expect(inspection.strict().parse(response.body).revision).toBe(1);
    }
    expect((await agent.get(`/api/inspections?vehicleId=${car.id}`)).body.total).toBe(1);
  });

  it('are listed with the vehicle and its customer', async () => {
    const { agent, car, save } = await setup();
    await save(inspectionOf(car.id)).expect(201);
    const { body } = await agent.get('/api/inspections').expect(200);
    expect(inspectionSummary.strict().parse(body.items[0])).toMatchObject({
      vehicle: { make: 'Opel', model: null, plate: null },
      customerName: 'Anna Beispiel',
    });
  });

  it('keep measurements', async () => {
    const { agent, car, path, save } = await setup();
    const measurements: Measurement[] = [
      {
        signal: 'battery',
        value: 12.46,
        takenAt: '2026-12-15T10:05:00.000Z',
        source: 'adapter',
      },
    ];
    const body = inspectionOf(car.id, { measurements });
    await save(body).expect(201);
    expect((await agent.get(path)).body.measurements).toEqual(measurements);
    expect((await save(body).expect(200)).body.revision).toBe(1);
    const change = inspectionOf(car.id, {
      measurements: [{ ...measurements[0]!, value: 12.2 }],
      baseRevision: 1,
    });
    expect((await save(change).expect(200)).body.revision).toBe(2);
  });

  it('keep a diagnosis and refuse impossible codes', async () => {
    const { agent, car, path, save } = await setup();
    const diagnosis = diagnosisFrom('adapter');
    const body = inspectionOf(car.id, { diagnosis });
    await save(body).expect(201);
    expect((await agent.get(path)).body.diagnosis).toEqual(diagnosis);
    expect((await save(body).expect(200)).body.revision).toBe(1);
    const invalid = { ...diagnosis, stored: ['<b>P0301</b>'] };
    await save(inspectionOf(car.id, { diagnosis: invalid, baseRevision: 1 })).expect(400);
  });

  it('take simulated values in a demo workshop only', async () => {
    const simulated = (vehicleId: string) =>
      inspectionOf(vehicleId, {
        measurements: [
          {
            signal: 'battery',
            value: 12.5,
            takenAt: '2026-12-15T10:05:00.000Z',
            source: 'emulator',
          },
        ],
      });
    const { agent, car, path, save } = await setup();
    const refused = await save(simulated(car.id)).expect(422);
    expect(refused.body.code).toBe('simulated_data');
    await save(inspectionOf(car.id, { diagnosis: diagnosisFrom('emulator') })).expect(
      422,
    );
    await agent.get(path).expect(404);

    // Imported values are real data from another tool and belong in any workshop.
    const imported = await save(
      inspectionOf(car.id, {
        measurements: [
          {
            signal: 'speed',
            value: 32,
            takenAt: '2026-12-15T10:05:00.000Z',
            source: 'imported',
          },
        ],
        diagnosis: diagnosisFrom('imported'),
      }),
    ).expect(201);
    expect(imported.body).toMatchObject({
      measurements: [{ signal: 'speed', source: 'imported' }],
      diagnosis: { source: 'imported' },
    });

    const visitor = request.agent(app.getHttpServer()).set('Origin', ORIGIN);
    await visitor.post('/api/auth/demo').expect(201);
    const { body } = await visitor.get('/api/vehicles').expect(200);
    await visitor.put(path).send(simulated(body.items[0].id)).expect(201);
  });

  it('count revisions and accept a repeated change', async () => {
    const { car, save } = await setup();
    await save(inspectionOf(car.id)).expect(201);
    const change = inspectionOf(car.id, { status: 'completed', baseRevision: 1 });
    expect((await save(change).expect(200)).body).toMatchObject({
      revision: 2,
      status: 'completed',
    });
    expect((await save(change).expect(200)).body.revision).toBe(2);
  });

  it('never overwrite a newer version silently', async () => {
    const { agent, car, path, save } = await setup();
    await save(inspectionOf(car.id)).expect(201);
    await save(inspectionOf(car.id, { conclusion: 'From the laptop', baseRevision: 1 }));
    const { body } = await save(
      inspectionOf(car.id, { conclusion: 'From the phone', baseRevision: 1 }),
    ).expect(409);
    expect(body).toMatchObject({
      code: 'outdated_revision',
      current: { revision: 2, conclusion: 'From the laptop' },
    });
    expect((await agent.get(path)).body.conclusion).toBe('From the laptop');
  });

  it('let only one of two simultaneous changes win', async () => {
    const { car, save } = await setup();
    await save(inspectionOf(car.id)).expect(201);
    const responses = await Promise.all(
      ['A', 'B'].map((conclusion) =>
        save(inspectionOf(car.id, { conclusion, baseRevision: 1 })),
      ),
    );
    expect(responses.map(({ status }) => status).toSorted((a, b) => a - b)).toEqual([
      200, 409,
    ]);
  });

  it('do not come back after they were deleted', async () => {
    const { agent, car, path, save } = await setup();
    await save(inspectionOf(car.id)).expect(201);
    await agent.delete(path).expect(204);
    await save(inspectionOf(car.id, { baseRevision: 1 })).expect(404);
  });
});

describe('errors', () => {
  it('name the invalid fields', async () => {
    const { agent } = await signIn(app);
    const response = await agent.post('/api/customers').send({ email: 'x' }).expect(400);
    expect(response.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(response.body.code).toBe('invalid_request');
    expect(response.body.issues.map(({ path }: { path: string }) => path)).toEqual([
      'name',
      'email',
    ]);
  });

  it('cover malformed requests and unknown paths', async () => {
    const { agent } = await signIn(app);
    const malformed = await agent
      .post('/api/customers')
      .set('Content-Type', 'application/json')
      .send('{')
      .expect(400);
    expect(malformed.body.code).toBe('invalid_request');
    await agent.get('/api/customers/not-a-uuid').expect(404);
    expect((await agent.get('/api/nothing').expect(404)).body.code).toBe('not_found');
  });

  it('require a session everywhere except public endpoints', async () => {
    const http = request(app.getHttpServer());
    for (const path of ['/api/customers', '/api/vehicles', '/api/inspections']) {
      expect((await http.get(path).expect(401)).body.code).toBe('not_signed_in');
    }
    await http.get('/api/health/live').expect(204);
    await http.get('/api/health/ready').expect(204);
  });
});
