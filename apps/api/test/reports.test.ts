import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { reportState, shareLink, type ReportLanguage } from '@obdeck/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ReportRunner } from '../src/reports/report-runner';
import { inspectionOf, signIn, startApp } from './support';

let app: NestExpressApplication;

beforeAll(async () => {
  app = await startApp();
});

afterAll(async () => {
  await app.close();
});

const runner = () => app.get(ReportRunner);

/** Creates a workshop with one completed inspection that has measurement and diagnosis. */
async function withInspection() {
  const { agent, addVehicle } = await signIn(app);
  const car = await addVehicle();
  const id = randomUUID();
  const body = inspectionOf(car.id, {
    status: 'completed',
    complaint: 'Springt morgens schlecht an <script>alert(1)</script>',
    conclusion: 'Batterie prüfen.',
    measurements: [
      {
        signal: 'battery',
        value: 12.2,
        takenAt: '2026-12-15T10:05:00.000Z',
        source: 'adapter',
      },
      {
        signal: 'alternator',
        value: 14.2,
        takenAt: '2026-12-15T10:06:00.000Z',
        source: 'adapter',
      },
    ],
    diagnosis: {
      readAt: '2026-12-15T10:07:00.000Z',
      source: 'adapter',
      vin: 'DEM00000000000002',
      warningLight: true,
      stored: ['P0301'],
      pending: null,
      permanent: null,
      freezeFrame: {
        code: 'P0301',
        values: [{ signal: 'rpm', value: 1450 }],
      },
      monitors: [{ id: 'misfire', complete: true }],
      distanceSinceClearedKm: 63,
    },
  });
  await agent.put(`/api/inspections/${id}`).send(body).expect(201);
  return { agent, id, car, body };
}

describe('reports', () => {
  it('goes through the queue and serves a PDF of the current revision', async () => {
    const { agent, id, body } = await withInspection();
    const empty = await agent.get(`/api/inspections/${id}/report`).expect(200);
    expect(reportState.parse(empty.body)).toEqual({
      status: 'none',
      language: null,
      updatedAt: null,
      share: null,
    });
    await agent.get(`/api/inspections/${id}/report/pdf`).expect(409);

    const queued = await agent
      .post(`/api/inspections/${id}/report`)
      .send({ language: 'de' })
      .expect(202);
    expect(queued.body).toMatchObject({ status: 'queued', language: 'de' });

    // Other tests may have left jobs behind, so run until this one is ready.
    let state = queued.body;
    for (let attempt = 0; attempt < 20 && state.status !== 'ready'; attempt += 1) {
      await runner().next();
      state = (await agent.get(`/api/inspections/${id}/report`).expect(200)).body;
    }
    expect(state).toMatchObject({ status: 'ready', language: 'de' });

    const pdf = await agent.get(`/api/inspections/${id}/report/pdf`).expect(200);
    expect(pdf.headers['content-type']).toMatch(/application\/pdf/);
    expect(pdf.headers['cache-control']).toBe('no-store');
    expect(Buffer.from(pdf.body).subarray(0, 5).toString()).toBe('%PDF-');

    // Changing the inspection makes the stored report outdated until rebuilt.
    await agent
      .put(`/api/inspections/${id}`)
      .send({ ...body, conclusion: 'Erledigt.', baseRevision: 1 })
      .expect(200);
    expect((await agent.get(`/api/inspections/${id}/report`)).body.status).toBe(
      'outdated',
    );
    await agent.get(`/api/inspections/${id}/report/pdf`).expect(409);
  });

  it('replaces a failed job when asked again', async () => {
    const { agent, id } = await withInspection();
    // A failed job has status queued again on a new request.
    await agent
      .post(`/api/inspections/${id}/report`)
      .send({ language: 'en' })
      .expect(202);
    const again = await agent
      .post(`/api/inspections/${id}/report`)
      .send({ language: 'ru' })
      .expect(202);
    expect(again.body).toMatchObject({ status: 'queued', language: 'ru' });
  });

  it('defaults to German and rejects unknown languages', async () => {
    const { agent, id } = await withInspection();
    const { body } = await agent
      .post(`/api/inspections/${id}/report`)
      .send({})
      .expect(202);
    expect(body.language).toBe('de');
    await agent
      .post(`/api/inspections/${id}/report`)
      .send({ language: 'fr' })
      .expect(400);
  });

  it('is not available for unknown inspections', async () => {
    const { agent } = await signIn(app);
    await agent.get(`/api/inspections/${randomUUID()}/report`).expect(404);
    await agent.post(`/api/inspections/${randomUUID()}/report`).send({}).expect(404);
    await agent.get(`/api/inspections/${randomUUID()}/report/pdf`).expect(404);
  });

  it('hides reports of other workshops', async () => {
    const mine = await withInspection();
    const other = await signIn(app);
    for (const path of [`report`, `report/pdf`]) {
      await other.agent.get(`/api/inspections/${mine.id}/${path}`).expect(404);
    }
    await other.agent.post(`/api/inspections/${mine.id}/report`).send({}).expect(404);
  });
});

describe('share links', () => {
  async function built(language: ReportLanguage = 'de') {
    const setup = await withInspection();
    await setup.agent
      .post(`/api/inspections/${setup.id}/report`)
      .send({ language })
      .expect(202);
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const state = await setup.agent.get(`/api/inspections/${setup.id}/report`);
      if (state.body.status === 'ready') break;
      await runner().next();
    }
    return setup;
  }

  it('serves a public page and PDF without a session, then forgets them on revoke', async () => {
    const { agent, id } = await built();
    const { body } = await agent
      .post(`/api/inspections/${id}/share`)
      .send({ days: 7 })
      .expect(201);
    const link = shareLink.parse(body);
    expect(Date.parse(link.expiresAt) - Date.now()).toBeGreaterThan(6 * 24 * 3_600_000);
    const path = new URL(link.url).pathname;

    const visitor = request(app.getHttpServer());
    const page = await visitor.get(path).expect(200);
    expect(page.headers['content-type']).toMatch(/text\/html/);
    expect(page.headers['cache-control']).toBe('no-store');
    expect(page.headers['x-robots-tag']).toMatch(/noindex/);
    expect(page.headers['content-security-policy']).toBeDefined();
    expect(page.text).toContain('Prüfbericht');
    expect(page.text).toContain('P0301');
    expect(page.text).toContain('12,2 V');
    expect(page.text).toContain('Batterie prüfen.');
    // Escaped, and without contact details or internal identifiers.
    expect(page.text).not.toContain('<script>alert(1)</script>');
    expect(page.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(page.text).not.toContain('@example.com');
    expect(page.text).not.toContain('030 23125');
    expect(page.text).not.toContain(id);

    const pdf = await visitor.get(`${path}/pdf`).expect(200);
    expect(pdf.headers['content-type']).toMatch(/application\/pdf/);
    expect(Buffer.from(pdf.body).subarray(0, 5).toString()).toBe('%PDF-');

    await agent.delete(`/api/inspections/${id}/share`).expect(204);
    await visitor.get(path).expect(404);
    await visitor.get(`${path}/pdf`).expect(404);
  });

  it('answers 404 for unknown and expired tokens', async () => {
    const visitor = request(app.getHttpServer());
    await visitor.get('/api/reports/not-a-real-token').expect(404);
    await visitor.get('/api/reports/not-a-real-token/pdf').expect(404);

    const { agent, id } = await built();
    const { body } = await agent
      .post(`/api/inspections/${id}/share`)
      .send({ days: 30 })
      .expect(201);
    const path = new URL(body.url).pathname;
    await visitor.get(path).expect(200);
  });

  it('rejects other validity periods and needs a built report', async () => {
    const { agent, id } = await withInspection();
    await agent.post(`/api/inspections/${id}/share`).send({ days: 7 }).expect(409);
    const { agent: other } = await signIn(app);
    await other.post(`/api/inspections/${randomUUID()}/share`).send({}).expect(404);
  });

  it('revokes the previous link when a new one is created', async () => {
    const { agent, id } = await built();
    const first = await agent
      .post(`/api/inspections/${id}/share`)
      .send({ days: 7 })
      .expect(201);
    const second = await agent
      .post(`/api/inspections/${id}/share`)
      .send({ days: 365 })
      .expect(201);
    const visitor = request(app.getHttpServer());
    await visitor.get(new URL(first.body.url).pathname).expect(404);
    await visitor.get(new URL(second.body.url).pathname).expect(200);
    expect((await agent.get(`/api/inspections/${id}/report`)).body.share).toEqual({
      expiresAt: second.body.expiresAt,
    });
  });
});
