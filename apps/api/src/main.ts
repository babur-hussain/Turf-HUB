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

  // Enforce bounded JSON/request body size against memory exhaustion DoS
  expressApp.use((req: Request, res: Response, next: () => void) => {
    const contentLength = Number(req.headers['content-length'] || 0);
    if (contentLength > 1024 * 1024) {
      res.status(413).json({
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request body exceeds 1 MB limit.',
      });
      return;
    }
    next();
  });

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
        const isProd = process.env.NODE_ENV === 'production';

        // Local development & loopbacks ONLY outside production
        if (
          !isProd &&
          (host === 'localhost' ||
            host === '127.0.0.1' ||
            host === '0.0.0.0' ||
            host.endsWith('.local'))
        ) {
          return callback(null, true);
        }

        // Official platform domains only (no wildcard vercel.app)
        if (
          host === 'turfhub.in' ||
          host.endsWith('.turfhub.in') ||
          host === 'lfvs.in' ||
          host.endsWith('.lfvs.in') ||
          host === 'turf-hub-nine.vercel.app' ||
          host === 'turf-hub-k6zf.vercel.app'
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

  // Public Build Metadata Endpoint (rate-limited + stripped internal commit/env info in prod)
  const versionRateMap = new Map<string, { count: number; resetAt: number }>();
  expressApp.get('/version', (req: Request, res: Response) => {
    const now = Date.now();
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    if (versionRateMap.size > 5000) {
      for (const [k, v] of versionRateMap.entries()) {
        if (v.resetAt <= now) versionRateMap.delete(k);
      }
      if (versionRateMap.size >= 5000) versionRateMap.clear();
    }
    const existing = versionRateMap.get(clientIp);
    const bucket =
      existing && existing.resetAt > now ? existing : { count: 0, resetAt: now + 60000 };
    bucket.count += 1;
    versionRateMap.set(clientIp, bucket);
    if (bucket.count > 60) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      res.status(429).json({
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests. Please try again shortly.',
      });
      return;
    }

    if (process.env.NODE_ENV === 'production') {
      res.json({
        name: 'turfhub-api',
        version: process.env.npm_package_version || '0.1.0',
        status: 'ok',
      });
      return;
    }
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
