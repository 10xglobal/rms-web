import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp, setupSwagger } from './app.setup';
import { APP_TIMEZONE } from './common/time/dates';
import type { Env } from './config/env';

async function bootstrap(): Promise<void> {
  // Business dates never depend on this, but logs and libraries read it.
  process.env.TZ = APP_TIMEZONE;
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: false });
  configureApp(app);
  const config = app.get(ConfigService<Env, true>);
  const docs = config.get('API_DOCS_ENABLED', { infer: true });
  if (docs) setupSwagger(app);
  const port = config.get('PORT', { infer: true });
  await app.listen(port);
  Logger.log(`RMS API listening on http://localhost:${port}/api/v1${docs ? ' (docs at /api/docs)' : ''}`, 'Bootstrap');
}

void bootstrap();
