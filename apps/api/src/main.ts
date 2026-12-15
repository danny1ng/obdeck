import { createApp } from './app';
import { loadConfig } from './config';

const config = loadConfig(process.env);
const app = await createApp(config);
await app.listen(config.port);
