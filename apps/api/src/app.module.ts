import './common/utils/suppress-aws-warning';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { LoggerModule } from 'nestjs-pino';
import { validateEnv } from './config/env.config';
import { DatabaseModule } from './database/database.module';
import { FirebaseModule } from './firebase/firebase.module';
import { HealthModule } from './health/health.module';
import { StorageModule } from './modules/storage/storage.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { AdminModule } from './modules/admin/admin.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { VenuesModule } from './modules/venues/venues.module';
import { PricingModule } from './modules/pricing/pricing.module';
import { AvailabilityModule } from './modules/availability/availability.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { IdempotencyModule } from './modules/idempotency/idempotency.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { MetricsModule } from './modules/metrics/metrics.module';
import { ScoringModule } from './modules/scoring/scoring.module';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { NoSqlSanitizerMiddleware } from './common/middleware/nosql-sanitizer.middleware';
import { pinoLoggerOptions } from './common/logger/pino-logger.config';
import { FirebaseAuthGuard } from './common/guards/firebase-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { AdminSecurityGuard } from './common/guards/admin-security.guard';
import { AppThrottlerGuard } from './common/guards/app-throttler.guard';
import { UserRateLimitGuard } from './common/guards/user-rate-limit.guard';
import { TenantContextInterceptor } from './common/tenant/tenant-context.interceptor';
import { AdminAuditLogInterceptor } from './common/interceptors/admin-audit-log.interceptor';
import { RedisThrottlerStorageService } from './common/throttler/redis-throttler-storage.service';
import { RedisThrottlerStorageModule } from './common/throttler/redis-throttler-storage.module';

@Module({
  imports: [
    // Zod-validated environment configuration
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      envFilePath: ['.env', '.env.local'],
    }),

    // Event Emitter for domain events
    EventEmitterModule.forRoot(),

    // Structured JSON logging with Pino
    LoggerModule.forRoot(pinoLoggerOptions),

    // Rate limiting with Throttler backed by Redis storage
    RedisThrottlerStorageModule,
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule, RedisThrottlerStorageModule],
      inject: [ConfigService, RedisThrottlerStorageService],
      useFactory: (config: ConfigService, redisStorage: RedisThrottlerStorageService) => ({
        throttlers: [
          {
            name: 'burst',
            ttl: 10000,
            limit: config.get<number>('THROTTLE_BURST_LIMIT') || 50,
          },
          {
            name: 'default',
            ttl: config.get<number>('THROTTLE_TTL') || 60000,
            limit: config.get<number>('THROTTLE_LIMIT') || 150,
          },
        ],
        storage: redisStorage,
      }),
    }),

    // Core Database, Storage & Third-Party modules
    DatabaseModule,
    FirebaseModule,
    HealthModule,
    StorageModule,

    // Feature Modules
    UsersModule,
    AdminModule,
    AuthModule,
    TenantsModule,
    PaymentsModule,
    VenuesModule,
    PricingModule,
    AvailabilityModule,
    ScoringModule,
    BookingsModule,
    IdempotencyModule,
    NotificationsModule,
    MetricsModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: AppThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: FirebaseAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AdminSecurityGuard,
    },
    {
      provide: APP_GUARD,
      useClass: UserRateLimitGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TenantContextInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: AdminAuditLogInterceptor,
    },
  ],
  exports: [RedisThrottlerStorageModule],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
    consumer.apply(NoSqlSanitizerMiddleware).forRoutes('*');
  }
}
