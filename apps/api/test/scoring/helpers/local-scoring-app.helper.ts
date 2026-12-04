import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR, Reflector } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { MongooseModule, getModelToken, getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Connection, Model } from 'mongoose';
import 'reflect-metadata';
import { FirebaseAdminService } from '../../../src/firebase/firebase.module';
import { FirebaseAuthGuard } from '../../../src/common/guards/firebase-auth.guard';
import { RolesGuard } from '../../../src/common/guards/roles.guard';
import { TenantPermissionGuard } from '../../../src/common/guards/tenant-permission.guard';
import { OptionalAuthInterceptor } from '../../../src/common/interceptors/optional-auth.interceptor';
import { TenantContextInterceptor } from '../../../src/common/tenant/tenant-context.interceptor';
import { NoSqlSanitizerMiddleware } from '../../../src/common/middleware/nosql-sanitizer.middleware';
import { RedisService } from '../../../src/database/redis.service';
import { MetricsService } from '../../../src/modules/metrics/metrics.service';
import { StorageService } from '../../../src/modules/storage/storage.service';
import { User, UserDocument, UserSchema } from '../../../src/modules/users/schemas/user.schema';
import { UserRepository } from '../../../src/modules/users/repositories/user.repository';
import { UserCacheService } from '../../../src/modules/users/services/user-cache.service';
import {
  Tenant,
  TenantDocument,
  TenantSchema,
} from '../../../src/modules/tenants/schemas/tenant.schema';
import { TenantRepository } from '../../../src/modules/tenants/repositories/tenant.repository';
import { AdminTenantService } from '../../../src/modules/tenants/services/admin-tenant.service';
import { AdminTenantController } from '../../../src/modules/tenants/controllers/admin-tenant.controller';
import {
  Venue,
  VenueDocument,
  VenueSchema,
} from '../../../src/modules/venues/schemas/venue.schema';
import {
  Ground,
  GroundDocument,
  GroundSchema,
} from '../../../src/modules/venues/schemas/ground.schema';
import { VenueRepository } from '../../../src/modules/venues/repositories/venue.repository';
import { GroundRepository } from '../../../src/modules/venues/repositories/ground.repository';
import {
  Booking,
  BookingDocument,
  BookingSchema,
} from '../../../src/modules/bookings/schemas/booking.schema';
import { BookingRepository } from '../../../src/modules/bookings/repositories/booking.repository';
import { AuditLog, AuditLogSchema } from '../../../src/modules/admin/schemas/audit-log.schema';
import { AuditLogService } from '../../../src/modules/admin/services/audit-log.service';
import {
  ApprovalRequest,
  ApprovalRequestDocument,
  ApprovalRequestSchema,
} from '../../../src/modules/admin/schemas/approval-request.schema';
import { ApprovalRequestsService } from '../../../src/modules/admin/services/approval-requests.service';
import { ApprovalRequestsController } from '../../../src/modules/admin/controllers/approval-requests.controller';
import {
  AdminSetting,
  AdminSettingDocument,
  AdminSettingSchema,
} from '../../../src/modules/admin/schemas/admin-settings.schema';
import { AdminSettingsService } from '../../../src/modules/admin/services/admin-settings.service';
import { AdminSettingsController } from '../../../src/modules/admin/controllers/admin-settings.controller';
import { TransferService } from '../../../src/modules/payments/services/transfer.service';
import { RefundSagaService } from '../../../src/modules/payments/services/refund-saga.service';
import {
  Match,
  MatchDocument,
  MatchSchema,
} from '../../../src/modules/scoring/schemas/match.schema';
import {
  MatchEvent,
  MatchEventDocument,
  MatchEventSchema,
} from '../../../src/modules/scoring/schemas/match-event.schema';
import {
  MatchEventVoid,
  MatchEventVoidSchema,
} from '../../../src/modules/scoring/schemas/match-event-void.schema';
import {
  MatchSnapshot,
  MatchSnapshotSchema,
} from '../../../src/modules/scoring/schemas/match-snapshot.schema';
import {
  TvDisplay,
  TvDisplayDocument,
  TvDisplaySchema,
} from '../../../src/modules/scoring/schemas/tv-display.schema';
import {
  PairingSession,
  PairingSessionDocument,
  PairingSessionSchema,
} from '../../../src/modules/scoring/schemas/pairing-session.schema';
import {
  MatchFollow,
  MatchFollowDocument,
  MatchFollowSchema,
} from '../../../src/modules/scoring/schemas/match-follow.schema';
import { MatchRepository } from '../../../src/modules/scoring/repositories/match.repository';
import { MatchEventRepository } from '../../../src/modules/scoring/repositories/match-event.repository';
import { TvDisplayRepository } from '../../../src/modules/scoring/repositories/tv-display.repository';
import { EventStoreService } from '../../../src/modules/scoring/services/event-store.service';
import { ScorerLeaseService } from '../../../src/modules/scoring/services/scorer-lease.service';
import { ScoringStreamService } from '../../../src/modules/scoring/services/scoring-stream.service';
import { ScoringArchiveService } from '../../../src/modules/scoring/services/scoring-archive.service';
import { UserAnonymizationService } from '../../../src/modules/scoring/services/user-anonymization.service';
import { ScoringService } from '../../../src/modules/scoring/services/scoring.service';
import { TvDisplayService } from '../../../src/modules/scoring/services/tv-display.service';
import { DeviceAuthGuard } from '../../../src/modules/scoring/guards/device-auth.guard';
import { OwnerMatchController } from '../../../src/modules/scoring/controllers/owner-match.controller';
import { OwnerScoringContextController } from '../../../src/modules/scoring/controllers/owner-scoring-context.controller';
import { PublicMatchController } from '../../../src/modules/scoring/controllers/public-match.controller';
import { AdminMatchController } from '../../../src/modules/scoring/controllers/admin-match.controller';
import { TvDisplayController } from '../../../src/modules/scoring/controllers/tv-display.controller';
import { PlayerMatchFollowController } from '../../../src/modules/scoring/controllers/player-match-follow.controller';
import { MetaController } from '../../../src/modules/venues/controllers/meta.controller';

export interface LocalScoringHarness {
  replSet: MongoMemoryReplSet;
  app: INestApplication;
  connection: Connection;
  models: {
    user: Model<UserDocument>;
    tenant: Model<TenantDocument>;
    venue: Model<VenueDocument>;
    ground: Model<GroundDocument>;
    booking: Model<BookingDocument>;
    match: Model<MatchDocument>;
    matchEvent: Model<MatchEventDocument>;
    tvDisplay: Model<TvDisplayDocument>;
    pairingSession: Model<PairingSessionDocument>;
    matchFollow: Model<MatchFollowDocument>;
    approvalRequest: Model<ApprovalRequestDocument>;
    adminSetting: Model<AdminSettingDocument>;
  };
  auditEntries: any[];
  close: () => Promise<void>;
  clearDb: () => Promise<void>;
}

export async function createLocalScoringHarness(
  envOverrides: Record<string, string | number | boolean> = {},
): Promise<LocalScoringHarness> {
  // Vitest uses esbuild without emitDecoratorMetadata, so restore design:paramtypes for Nest DI
  const wire = (target: any, deps: any[]) =>
    Reflect.defineMetadata('design:paramtypes', deps, target);
  wire(FirebaseAuthGuard, [
    Reflector,
    FirebaseAdminService,
    UserRepository,
    UserCacheService,
    ConfigService,
  ]);
  wire(RolesGuard, [Reflector]);
  wire(TenantPermissionGuard, [Reflector]);
  wire(TenantContextInterceptor, [Reflector]);
  wire(OptionalAuthInterceptor, [FirebaseAdminService, UserRepository, UserCacheService]);
  wire(RedisService, [ConfigService]);
  wire(UserCacheService, [ConfigService]);
  wire(AdminTenantService, [
    TenantRepository,
    StorageService,
    AuditLogService,
    ConfigService,
    EventEmitter2,
  ]);
  wire(AdminTenantController, [AdminTenantService]);
  wire(MetaController, [VenueRepository, AdminSettingsService]);
  wire(AdminSettingsService, [Model, AuditLogService, RedisService]);
  wire(AdminSettingsController, [AdminSettingsService]);
  wire(ScoringArchiveService, [
    ConfigService,
    StorageService,
    MatchRepository,
    MatchEventRepository,
  ]);
  wire(UserAnonymizationService, [
    UserRepository,
    UserCacheService,
    MatchRepository,
    EventStoreService,
    ScoringArchiveService,
    AuditLogService,
  ]);
  wire(EventStoreService, [
    Connection,
    MatchRepository,
    MatchEventRepository,
    ConfigService,
    ScoringArchiveService,
  ]);
  wire(ScorerLeaseService, [MatchRepository, ConfigService, AuditLogService]);
  wire(ScoringStreamService, [RedisService, ConfigService, MetricsService]);
  wire(ScoringService, [
    MatchRepository,
    MatchEventRepository,
    EventStoreService,
    ScorerLeaseService,
    ScoringStreamService,
    VenueRepository,
    GroundRepository,
    BookingRepository,
    TenantRepository,
    RedisService,
    ConfigService,
    AuditLogService,
    EventEmitter2,
    MetricsService,
    AdminSettingsService,
    Model,
  ]);
  wire(TvDisplayRepository, [Model, Model]);
  wire(TvDisplayService, [
    TvDisplayRepository,
    MatchRepository,
    VenueRepository,
    GroundRepository,
    EventStoreService,
    RedisService,
  ]);
  wire(DeviceAuthGuard, [TvDisplayRepository, RedisService]);
  wire(TvDisplayController, [TvDisplayService]);
  wire(PlayerMatchFollowController, [ScoringService]);
  wire(ApprovalRequestsService, [
    Model,
    AuditLogService,
    AdminTenantService,
    TransferService,
    RefundSagaService,
    ScoringService,
  ]);
  wire(ApprovalRequestsController, [ApprovalRequestsService]);
  wire(OwnerMatchController, [ScoringService, ScorerLeaseService]);
  wire(PublicMatchController, [ScoringService]);
  wire(AdminMatchController, [ScoringService, ApprovalRequestsService, ConfigService]);

  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  const mongoUri = replSet.getUri();

  const auditEntries: any[] = [];
  const fakeFirebaseAdmin = {
    onModuleInit: () => {},
    verifyIdToken: async (token: string) => ({
      uid: token,
      phone_number: '+919999900000',
      email: `${token}@turfhub.local`,
      name: token,
    }),
    verifyAppCheckToken: async () => true,
  };
  const fakeAuditLog = {
    record: async (entry: any) => {
      auditEntries.push(entry);
      return { id: 'audit-1', _id: 'audit-1', ...entry };
    },
  };
  const mockStorageBuffers = new Map<string, Buffer>();
  const fakeStorage = {
    getPresignedDownloadUrl: async (_b: string, k: string) => `https://s3.local/${k}`,
    getPresignedUploadUrl: async (_b: string, k: string) => `https://s3.local/upload/${k}`,
    headObject: async (b: string, k: string) => {
      const buf = mockStorageBuffers.get(`${b}:${k}`);
      return buf
        ? { exists: true, sizeBytes: buf.byteLength, contentType: 'application/gzip' }
        : { exists: false };
    },
    putObject: async (b: string, k: string, body: Buffer) => {
      mockStorageBuffers.set(`${b}:${k}`, Buffer.from(body));
    },
    getObjectBuffer: async (b: string, k: string) => {
      const buf = mockStorageBuffers.get(`${b}:${k}`);
      if (!buf) throw new Error(`Mock S3 object not found: ${b}/${k}`);
      return Buffer.from(buf);
    },
    deleteObject: async (b: string, k: string) => {
      mockStorageBuffers.delete(`${b}:${k}`);
    },
  };

  const defaults: Record<string, any> = {
    NODE_ENV: 'test',
    MONGO_URI: mongoUri,
    REDIS_HOST: '',
    SCORING_ENABLED: 'true',
    SNAPSHOT_EVERY: 10,
    SCORER_LEASE_SECONDS: 300,
    SCORING_CORRECTION_WINDOW_DAYS: 7,
    SCORING_BOOKING_BUFFER_MINUTES: 60,
    SCORING_ARCHIVE_ENABLED: 'false',
    SCORING_ARCHIVE_AFTER_MONTHS: 12,
    SCORING_SSE_MAX_CONNECTIONS_PER_INSTANCE: 5000,
    SCORING_SSE_MAX_CONNECTIONS_PER_IP: 100,
    ADMIN_MAKER_CHECKER: 'true',
    APP_CHECK_ENFORCE: false,
    FIREBASE_CHECK_REVOKED: false,
    ADMIN_ALLOWED_IPS: '',
    S3_BUCKET_MEDIA: 'test-media',
    ...envOverrides,
  };

  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: [() => defaults],
      }),
      EventEmitterModule.forRoot(),
      MongooseModule.forRoot(mongoUri),
      MongooseModule.forFeature([
        { name: User.name, schema: UserSchema },
        { name: Tenant.name, schema: TenantSchema },
        { name: Venue.name, schema: VenueSchema },
        { name: Ground.name, schema: GroundSchema },
        { name: Booking.name, schema: BookingSchema },
        { name: AuditLog.name, schema: AuditLogSchema },
        { name: ApprovalRequest.name, schema: ApprovalRequestSchema },
        { name: AdminSetting.name, schema: AdminSettingSchema },
        { name: Match.name, schema: MatchSchema },
        { name: MatchEvent.name, schema: MatchEventSchema },
        { name: MatchEventVoid.name, schema: MatchEventVoidSchema },
        { name: MatchSnapshot.name, schema: MatchSnapshotSchema },
        { name: TvDisplay.name, schema: TvDisplaySchema },
        { name: PairingSession.name, schema: PairingSessionSchema },
        { name: MatchFollow.name, schema: MatchFollowSchema },
      ]),
    ],
    controllers: [
      OwnerMatchController,
      OwnerScoringContextController,
      PublicMatchController,
      AdminMatchController,
      AdminSettingsController,
      AdminTenantController,
      ApprovalRequestsController,
      TvDisplayController,
      PlayerMatchFollowController,
      MetaController,
    ],
    providers: [
      { provide: FirebaseAdminService, useValue: fakeFirebaseAdmin },
      { provide: AuditLogService, useValue: fakeAuditLog },
      { provide: StorageService, useValue: fakeStorage },
      { provide: TransferService, useValue: {} },
      { provide: RefundSagaService, useValue: {} },
      RedisService,
      MetricsService,
      UserRepository,
      UserCacheService,
      TenantRepository,
      AdminTenantService,
      VenueRepository,
      GroundRepository,
      BookingRepository,
      MatchRepository,
      MatchEventRepository,
      TvDisplayRepository,
      ScoringArchiveService,
      UserAnonymizationService,
      EventStoreService,
      ScorerLeaseService,
      ScoringStreamService,
      ScoringService,
      TvDisplayService,
      DeviceAuthGuard,
      ApprovalRequestsService,
      AdminSettingsService,
      TenantPermissionGuard,
      OptionalAuthInterceptor,
      {
        provide: APP_GUARD,
        useClass: FirebaseAuthGuard,
      },
      {
        provide: APP_GUARD,
        useClass: RolesGuard,
      },
      {
        provide: APP_INTERCEPTOR,
        useClass: TenantContextInterceptor,
      },
    ],
  }).compile();

  const app = moduleRef.createNestApplication();
  @Catch()
  class TestErrorFilter implements ExceptionFilter {
    catch(exception: unknown, host: ArgumentsHost) {
      const ctx = host.switchToHttp();
      const res = ctx.getResponse();
      if (exception instanceof HttpException) {
        return res.status(exception.getStatus()).json(exception.getResponse());
      }
      console.error('UNHANDLED TEST ERROR:', exception);
      return res
        .status(500)
        .json({ message: (exception as any)?.message || 'Internal server error' });
    }
  }
  app.useGlobalFilters(new TestErrorFilter());
  const sanitizer = new NoSqlSanitizerMiddleware();
  app.use((req: any, res: any, next: any) => sanitizer.use(req, res, next));
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();

  const connection = app.get<Connection>(getConnectionToken());
  const models = {
    user: app.get<Model<UserDocument>>(getModelToken(User.name)),
    tenant: app.get<Model<TenantDocument>>(getModelToken(Tenant.name)),
    venue: app.get<Model<VenueDocument>>(getModelToken(Venue.name)),
    ground: app.get<Model<GroundDocument>>(getModelToken(Ground.name)),
    booking: app.get<Model<BookingDocument>>(getModelToken(Booking.name)),
    match: app.get<Model<MatchDocument>>(getModelToken(Match.name)),
    matchEvent: app.get<Model<MatchEventDocument>>(getModelToken(MatchEvent.name)),
    tvDisplay: app.get<Model<TvDisplayDocument>>(getModelToken(TvDisplay.name)),
    pairingSession: app.get<Model<PairingSessionDocument>>(getModelToken(PairingSession.name)),
    matchFollow: app.get<Model<MatchFollowDocument>>(getModelToken(MatchFollow.name)),
    approvalRequest: app.get<Model<ApprovalRequestDocument>>(getModelToken(ApprovalRequest.name)),
    adminSetting: app.get<Model<AdminSettingDocument>>(getModelToken(AdminSetting.name)),
  };

  return {
    replSet,
    app,
    connection,
    models,
    auditEntries,
    close: async () => {
      await app.close();
      await replSet.stop();
    },
    clearDb: async () => {
      const collections = connection.collections;
      for (const key of Object.keys(collections)) {
        // Note: match_events has append-only guard against deleteMany on Mongoose middleware,
        // so dropCollection or native collection.deleteMany bypasses mongoose hooks in test reset only.
        await collections[key]!.deleteMany({});
      }
      const userCache = app.get(UserCacheService) as any;
      userCache.memoryCache?.clear?.();
      const redisSvc = app.get(RedisService) as any;
      redisSvc.memoryCache?.clear?.();
      await app.get(AdminSettingsService).invalidateCache();
      auditEntries.length = 0;
    },
  };
}
