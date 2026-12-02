import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLog, AuditLogSchema } from './schemas/audit-log.schema';
import { AuditLogService } from './services/audit-log.service';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './services/admin-users.service';
import { ApprovalRequest, ApprovalRequestSchema } from './schemas/approval-request.schema';
import { ApprovalRequestsService } from './services/approval-requests.service';
import { ApprovalRequestsController } from './controllers/approval-requests.controller';
import { AdminSetting, AdminSettingSchema } from './schemas/admin-settings.schema';
import { AdminSettingsService } from './services/admin-settings.service';
import { AdminSettingsController } from './controllers/admin-settings.controller';
import { PiiRevealService } from './services/pii-reveal.service';
import { PiiRevealController } from './controllers/pii-reveal.controller';
import { AdminSseService } from './services/admin-sse.service';
import { AdminSseController } from './controllers/admin-sse.controller';
import { AdminNavController } from './controllers/admin-nav.controller';
import { AdminAuditController } from './controllers/admin-audit.controller';
import { AdminReviewsController } from './controllers/admin-reviews.controller';
import { RedisService } from '../../database/redis.service';
import { UsersModule } from '../users/users.module';
import { TenantsModule } from '../tenants/tenants.module';
import { PaymentsModule } from '../payments/payments.module';
import { BookingsModule } from '../bookings/bookings.module';
import { VenuesModule } from '../venues/venues.module';
import { ScoringModule } from '../scoring/scoring.module';
import { Tenant, TenantSchema } from '../tenants/schemas/tenant.schema';
import { Venue, VenueSchema } from '../venues/schemas/venue.schema';
import { Transfer, TransferSchema } from '../payments/schemas/transfer.schema';
import { Review, ReviewSchema } from '../venues/schemas/review.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { Booking, BookingSchema } from '../bookings/schemas/booking.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AuditLog.name, schema: AuditLogSchema },
      { name: ApprovalRequest.name, schema: ApprovalRequestSchema },
      { name: AdminSetting.name, schema: AdminSettingSchema },
      { name: Tenant.name, schema: TenantSchema },
      { name: Venue.name, schema: VenueSchema },
      { name: Transfer.name, schema: TransferSchema },
      { name: Review.name, schema: ReviewSchema },
      { name: User.name, schema: UserSchema },
      { name: Booking.name, schema: BookingSchema },
    ]),
    forwardRef(() => UsersModule),
    forwardRef(() => TenantsModule),
    forwardRef(() => PaymentsModule),
    forwardRef(() => BookingsModule),
    forwardRef(() => VenuesModule),
    forwardRef(() => ScoringModule),
  ],
  controllers: [
    AdminUsersController,
    ApprovalRequestsController,
    AdminSettingsController,
    PiiRevealController,
    AdminSseController,
    AdminNavController,
    AdminAuditController,
    AdminReviewsController,
  ],
  providers: [
    AuditLogService,
    AdminUsersService,
    ApprovalRequestsService,
    AdminSettingsService,
    PiiRevealService,
    AdminSseService,
    RedisService,
  ],
  exports: [
    AuditLogService,
    AdminUsersService,
    ApprovalRequestsService,
    AdminSettingsService,
    PiiRevealService,
    AdminSseService,
    MongooseModule,
  ],
})
export class AdminModule {}
