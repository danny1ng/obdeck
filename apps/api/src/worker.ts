import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { loadConfig } from './config';
import { ReportRunner } from './reports/report-runner';

const config = loadConfig(process.env);
const app = await NestFactory.createApplicationContext(
  AppModule.register(config),
  config.logs ? {} : { logger: ['error', 'warn'] },
);
const stop = new AbortController();
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => stop.abort());
}
Logger.log('Report worker started', 'Worker');
await app.get(ReportRunner).run(stop.signal);
Logger.log('Report worker stopped', 'Worker');
await app.close();
