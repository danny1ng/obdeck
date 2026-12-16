import { createServer, type Server } from 'node:http';
import { Logger } from '@nestjs/common';
import type { Config } from '../config';
import { metricsHandler } from './metrics';

/** Starts the metrics port. Separate from the API port, so the ingress cannot reach it. */
export function startMetricsServer(config: Config): Promise<Server> {
  const server = createServer(
    (request, response) => void metricsHandler(request, response),
  );
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.metricsPort, '0.0.0.0', () => {
      Logger.log(`Metrics on :${config.metricsPort}/metrics`, 'Metrics');
      resolve(server);
    });
  });
}
