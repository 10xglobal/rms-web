import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { waitUntil } from '@vercel/functions';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter';
import { SerializeDatesInterceptor } from './common/serialization/serialize-dates.interceptor';
import { createValidationPipe } from './common/validation/validation.pipe';
import type { Env } from './config/env';
import { NotificationDispatcher } from './notifications/dispatcher.service';

export const API_PREFIX = 'api/v1';

/** Everything main.ts and the e2e tests share, so tests run the real HTTP pipeline. */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(ConfigService<Env, true>);

  app.set('trust proxy', config.get('TRUST_PROXY_HOPS', { infer: true }));
  app.disable('x-powered-by');
  app.setGlobalPrefix(API_PREFIX);

  // Signature images arrive as PNG data URLs inside JSON, so allow more than the 100 kB default.
  app.useBodyParser('json', { limit: '5mb' });
  app.use(cookieParser());
  app.use(
    helmet({
      // JSON API: no HTML except Swagger, which needs its inline assets.
      contentSecurityPolicy: false,
      // Signed file URLs are loaded by <img> on the frontend origin.
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.enableCors({
    origin: config.get('FRONTEND_ORIGIN', { infer: true }),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Accept'],
    exposedHeaders: ['Content-Disposition'],
  });

  if (config.get('PLATFORM', { infer: true }) === 'vercel') {
    // Services queue messages and kick the dispatcher after their commit. A serverless function
    // is frozen once it answers, so keep it alive until those sends finish (receipts, invites).
    const dispatcher = app.get(NotificationDispatcher);
    app.use((_req: Request, res: Response, next: NextFunction) => {
      res.on('finish', () => waitUntil(dispatcher.whenIdle()));
      next();
    });
  }

  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new SerializeDatesInterceptor());
  app.enableShutdownHooks();
}

export function setupSwagger(app: NestExpressApplication): void {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('RMS API')
      .setDescription(
        'Rental Management System REST API. Money fields ending in Cents are integer LKR cents, ' +
          'rates ending in Bps are basis points. Contract: frontend/src/lib/api/types.ts.',
      )
      .setVersion('1')
      .addBearerAuth()
      .build(),
  );
  SwaggerModule.setup('api/docs', app, document, { jsonDocumentUrl: 'api/docs-json' });
}
