import 'reflect-metadata';
import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import type { Config } from './config';
import { serveDocs } from './docs/serve-docs';
import { observeRequests } from './metrics/metrics';

export async function createApp(config: Config): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.register(config),
    {
      logger: config.logs && new ConsoleLogger({ json: config.production }),
    },
  );
  observeRequests(app);
  app.setGlobalPrefix('api');
  app.set('trust proxy', config.trustedProxies);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { upgradeInsecureRequests: config.production ? [] : null },
      },
    }),
  );
  serveDocs(app, config);
  app.enableShutdownHooks();
  return app;
}
