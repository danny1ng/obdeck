import { describe, expect, it } from 'vitest';
import { metricsText, routeOf } from '../src/metrics/metrics';

describe('metrics', () => {
  it('exposes process metrics and the request metrics', async () => {
    const text = await metricsText();
    expect(text).toContain('obdeck_process_');
    expect(text).toMatch(/# TYPE obdeck_http_requests_total counter/);
  });

  it('labels a request by its path template, never by an id', () => {
    const request = {
      baseUrl: '/api',
      route: { path: '/vehicles/:id' },
      path: '/api/vehicles/019b0000-0000-7000-8000-000000000001',
    } as never;
    expect(routeOf(request, { statusCode: 200 } as never)).toBe('/api/vehicles/:id');
  });

  it('puts unknown paths into one bucket', () => {
    const missing = { baseUrl: '', path: '/api/whatever', route: undefined } as never;
    expect(routeOf(missing, { statusCode: 404 } as never)).toBe('/api/*');
    const page = { baseUrl: '', path: '/whatever', route: undefined } as never;
    expect(routeOf(page, { statusCode: 404 } as never)).toBe('/*');
  });
});
