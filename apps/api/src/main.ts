import { createApp } from './app';
import { loadConfig } from './config';
import { startMetricsServer } from './metrics/metrics.server';

const config = loadConfig(process.env);
const app = await createApp(config);
await app.listen(config.port);
await startMetricsServer(config);
