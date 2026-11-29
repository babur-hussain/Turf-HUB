import './common/utils/suppress-aws-warning';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import helmet from 'helmet';
import hpp from 'hpp';
import { Request, Response } from 'express';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { AppValidationPipe } from './common/pipes/validation.pipe';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });

  const configService = app.get(ConfigService);
  const logger = app.get(Logger);
  app.useLogger(logger);

  // Trust upstream proxies (ALB / local loopback) for client IP resolution
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.set('trust proxy', 'loopback, linklocal, uniquelocal');

  // Security Headers via Helmet
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
      hidePoweredBy: true,
    }),
  );

  // HTTP Parameter Pollution protection
  app.use(hpp());

  // CORS configuration
  const rawOrigins = configService.get<string>('CORS_ALLOWED_ORIGINS') || '';
  const allowedOrigins = rawOrigins
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

  app.enableCors({
    origin: (origin, callback) => {
      // Allow non-browser requests (no origin header, e.g. mobile apps, curl, server-to-server)
      if (!origin) {
        return callback(null, true);
      }

      // Check configured exact origins
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      try {
        const parsed = new URL(origin);
        const host = parsed.hostname;

        // Local development & loopbacks
        if (
          host === 'localhost' ||
          host === '127.0.0.1' ||
          host === '0.0.0.0' ||
          host.endsWith('.local')
        ) {
          return callback(null, true);
        }

        // Vercel deployments (production, previews, branch deploys)
        if (host === 'vercel.app' || host.endsWith('.vercel.app')) {
          return callback(null, true);
        }

        // Official platform domains
        if (
          host === 'turfhub.in' ||
          host.endsWith('.turfhub.in') ||
          host === 'lfvs.in' ||
          host.endsWith('.lfvs.in')
        ) {
          return callback(null, true);
        }
      } catch {
        // invalid URL
      }

      callback(new Error(`Origin "${origin}" not allowed by CORS policy`));
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Origin',
      'X-Requested-With',
      'Content-Type',
      'Accept',
      'Authorization',
      'X-Tenant-Id',
      'Idempotency-Key',
      'X-Request-Id',
      'x-firebase-appcheck',
      'traceparent',
      'baggage',
      'sentry-trace',
    ],
    exposedHeaders: ['X-Request-Id', 'Date', 'Retry-After'],
  });

  // Global API Prefix for Versioning
  const apiPrefix = configService.get<string>('API_PREFIX') || 'v1';
  app.setGlobalPrefix(apiPrefix, {
    exclude: ['docs', 'docs-json', 'version'],
  });

  // Public Build Metadata Endpoint
  expressApp.get('/version', (_req: Request, res: Response) => {
    res.json({
      name: 'turfhub-api',
      version: process.env.npm_package_version || '0.1.0',
      gitSha: process.env.GIT_SHA || process.env.COMMIT_SHA || 'dev',
      buildDate: process.env.BUILD_DATE || new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development',
    });
  });

  // Global Exception Filter
  app.useGlobalFilters(new AllExceptionsFilter());

  // Global Validation Pipe with strict whitelist & forbidden properties
  app.useGlobalPipes(new AppValidationPipe());

  // OpenAPI / Swagger Documentation (disabled in production)
  if (process.env.NODE_ENV !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('TurfHub API')
      .setDescription('Multi-tenant sports turf booking and facility management platform REST API')
      .setVersion('1.0')
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Provide Firebase ID Token',
        },
        'firebase-auth',
      )
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document);
  }

  // Graceful shutdown hooks
  app.enableShutdownHooks();

  const port = configService.get<number>('PORT') || 4000;
  await app.listen(port);
  logger.log(`🚀 TurfHub API running on http://localhost:${port}/${apiPrefix}`);
  if (process.env.NODE_ENV !== 'production') {
    logger.log(`📚 OpenAPI Docs available at http://localhost:${port}/docs`);
  }
}

bootstrap();
