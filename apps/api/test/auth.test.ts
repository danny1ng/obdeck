import type { NestExpressApplication } from '@nestjs/platform-express';
import { account } from '@obdeck/contracts';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccountService } from '../src/auth/account.service';
import { Database } from '../src/db/database';
import { customers, sessions, workshops } from '../src/db/schema';
import { ORIGIN, PASSWORD, signIn, startApp } from './support';

let app: NestExpressApplication;

beforeAll(async () => {
  app = await startApp();
});

afterAll(async () => {
  await app.close();
});

const http = () => request(app.getHttpServer());

describe('sign-in', () => {
  it('opens and closes a session', async () => {
    const { agent, email } = await signIn(app);
    const { body } = await agent.get('/api/auth/me').expect(200);
    expect(account.parse(body)).toMatchObject({
      user: { email },
      workshop: { name: 'Test', expiresAt: null },
    });
    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);
  });

  it('gives the same answer for a wrong password and an unknown e-mail', async () => {
    const { email } = await signIn(app);
    const wrong = await http().post('/api/auth/login').send({ email, password: 'nope' });
    const unknown = await http()
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'nope' });
    expect(wrong.status).toBe(401);
    expect(wrong.body).toMatchObject({ code: 'invalid_credentials' });
    expect(unknown.body).toEqual(wrong.body);
  });

  it('protects the cookie and stores only a hash of the token', async () => {
    const { email } = await signIn(app);
    const response = await http()
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const cookie = String(response.headers['set-cookie']);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);

    const token = /obdeck=([^;]+)/.exec(cookie)?.[1] ?? '';
    expect(token.length).toBeGreaterThanOrEqual(43);
    const stored = await app
      .get(Database)
      .accounts.select()
      .from(sessions)
      .where(eq(sessions.tokenHash, token));
    expect(stored).toEqual([]);
  });

  it('uses a Secure host cookie in production', async () => {
    const production = await startApp({ production: true });
    const response = await request(production.getHttpServer()).post('/api/auth/demo');
    expect(String(response.headers['set-cookie'])).toMatch(/^__Host-obdeck=.*Secure/);
    await production.close();
  });

  it('rejects an expired session', async () => {
    const { agent } = await signIn(app);
    const { body } = await agent.get('/api/auth/me');
    await app
      .get(Database)
      .accounts.update(sessions)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(sessions.workshopId, account.parse(body).workshop.id));
    await agent.get('/api/auth/me').expect(401);
  });

  it('limits attempts', async () => {
    const limited = await startApp({ authLimit: 3 });
    const attempt = () =>
      request(limited.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: 'nope' });
    for (let count = 0; count < 3; count += 1) await attempt().expect(401);
    const { body } = await attempt().expect(429);
    expect(body).toMatchObject({ code: 'too_many_requests' });
    await limited.close();
  });

  it('rejects changes from a foreign origin', async () => {
    const { agent } = await signIn(app);
    const { body } = await agent
      .post('/api/customers')
      .set('Origin', 'https://evil.test')
      .send({ name: 'X' })
      .expect(403);
    expect(body).toMatchObject({ code: 'foreign_origin' });
    await agent
      .post('/api/customers')
      .set('Origin', ORIGIN)
      .send({ name: 'X' })
      .expect(201);
  });

  it('accepts changes from its own documentation page', async () => {
    const { agent } = await signIn(app);
    const send = (site: string) =>
      agent
        .post('/api/customers')
        .set('Origin', 'http://localhost:3000')
        .set('Sec-Fetch-Site', site)
        .send({ name: 'X' });
    await send('same-origin').expect(201);
    await send('cross-site').expect(403);
    await send('same-site').expect(403);
  });
});

describe('demo', () => {
  it('gives every visitor a separate workshop with data', async () => {
    const first = request.agent(app.getHttpServer());
    const second = request.agent(app.getHttpServer());
    const { body } = await first.post('/api/auth/demo').expect(201);
    await second.post('/api/auth/demo').expect(201);
    expect(account.parse(body).user).toBeNull();
    const expiry = Date.parse(account.parse(body).workshop.expiresAt ?? '');
    expect(expiry - Date.now()).toBeGreaterThan(23 * 3_600_000);

    const list = await first.get('/api/customers').expect(200);
    expect(list.body.total).toBeGreaterThan(1);
    expect((await first.get('/api/inspections')).body.total).toBeGreaterThan(1);
    await first.delete(`/api/customers/${list.body.items[0].id}`).expect(204);
    expect((await second.get('/api/customers')).body.total).toBe(list.body.total);
  });

  it('is removed with all data after it expired', async () => {
    const visitor = request.agent(app.getHttpServer());
    const { body } = await visitor.post('/api/auth/demo').expect(201);
    const { id } = account.parse(body).workshop;
    const { agent } = await signIn(app);
    const database = app.get(Database);
    await database.accounts
      .update(workshops)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(workshops.id, id));

    await visitor.get('/api/auth/me').expect(401);
    await app.get(AccountService).deleteExpired();
    expect(
      await database.accounts.select().from(workshops).where(eq(workshops.id, id)),
    ).toEqual([]);
    expect(await database.forWorkshop(id, (tx) => tx.select().from(customers))).toEqual(
      [],
    );
    await agent.get('/api/auth/me').expect(200);
  });
});
