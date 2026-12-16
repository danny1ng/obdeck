import type { NestExpressApplication } from '@nestjs/platform-express';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { NextFunction, Request, Response } from 'express';
import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';

export const REGISTRY = new Registry();
collectDefaultMetrics({ register: REGISTRY, prefix: 'obdeck_' });

const requests = new Counter({
  name: 'obdeck_http_requests_total',
  help: 'HTTP requests by method, route and status class',
  labelNames: ['method', 'route', 'status'] as const,
  registers: [REGISTRY],
});

const duration = new Histogram({
  name: 'obdeck_http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [REGISTRY],
});

/** The path template a request matched, for example `/api/vehicles/:id`. Raw ids are never labels. */
export function routeOf(request: Request, response: Response): string {
  const route = (request as Request & { route?: { path?: string } }).route;
  const base = request.baseUrl ?? '';
  if (route?.path) return `${base}${route.path}`.replace(/\/+/g, '/') || '/';
  // No route matched: a scanner or a typo. Everything under /api is one bucket.
  return response.statusCode === 404
    ? request.path.startsWith('/api')
      ? '/api/*'
      : '/*'
    : base || '/';
}

/** Records request count and duration after the response. */
export function observeRequests(app: NestExpressApplication): void {
  app.use((request: Request, response: Response, next: NextFunction) => {
    const started = process.hrtime.bigint();
    response.on('finish', () => {
      const route = routeOf(request, response);
      const status = `${Math.floor(response.statusCode / 100)}xx`;
      requests.inc({ method: request.method, route, status });
      duration.observe(
        { method: request.method, route },
        Number(process.hrtime.bigint() - started) / 1e9,
      );
    });
    next();
  });
}

/** Serves `/metrics` and nothing else on its own port, so ingress never exposes it. */
export async function metricsHandler(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  if ((request.url ?? '').split('?')[0] !== '/metrics') {
    response.writeHead(404).end();
    return;
  }
  const text = await REGISTRY.metrics();
  response.writeHead(200, { 'Content-Type': REGISTRY.contentType }).end(text);
}

export async function metricsText(): Promise<string> {
  return REGISTRY.metrics();
}
