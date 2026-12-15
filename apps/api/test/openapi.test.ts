import type { NestExpressApplication } from '@nestjs/platform-express';
import { endpoints } from '@obdeck/contracts';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { startApp } from './support';

let app: NestExpressApplication;

beforeAll(async () => {
  app = await startApp();
});

afterAll(async () => {
  await app.close();
});

it('documents exactly the routes that exist', () => {
  const { router } = app.getHttpAdapter().getInstance() as Express;
  const routes = router.stack.flatMap(({ route }) =>
    route ? route.stack.map(({ method }) => `${method.toUpperCase()} ${route.path}`) : [],
  );
  const documented = endpoints.map(({ method, path }) => `${method} /api${path}`);
  expect(routes.toSorted()).toEqual(documented.toSorted());
});

it('serves the description and a page without third-party requests', async () => {
  const http = request(app.getHttpServer());
  const { body } = await http.get('/api/openapi.json').expect(200);
  expect(body.openapi).toBe('3.1.0');
  expect(body.paths['/api/inspections/{id}'].put.responses).toHaveProperty('409');

  const page = await http.get('/api/docs/').expect(200);
  expect(page.text).not.toMatch(/https?:\/\//);
  await http.get('/api/docs/swagger-ui-bundle.js').expect(200);
});
