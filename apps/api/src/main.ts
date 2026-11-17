import 'reflect-metadata';
import { existsSync } from 'node:fs';

// Load apps/api/.env for local development. Hosted environments inject variables directly.
if (existsSync('.env')) process.loadEnvFile('.env');
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { APP_ENV, AppEnv } from './config/env';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  configureApp(app);
  const env = app.get<AppEnv>(APP_ENV);
  await app.listen(env.PORT);
  Logger.log(
    `Duewise API listening on http://localhost:${env.PORT} (docs at /api/docs)`,
    'Bootstrap',
  );
}

void bootstrap();
