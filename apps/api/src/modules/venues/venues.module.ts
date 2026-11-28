import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Venue, VenueSchema } from './schemas/venue.schema';
import { Ground, GroundSchema } from './schemas/ground.schema';
import { VenueBlock, VenueBlockSchema } from './schemas/venue-block.schema';
import { Review, ReviewSchema } from './schemas/review.schema';
import { Tenant, TenantSchema } from '../tenants/schemas/tenant.schema';
import { PricingRule, PricingRuleSchema } from '../pricing/schemas/pricing-rule.schema';
import { VenueRepository } from './repositories/venue.repository';
import { GroundRepository } from './repositories/ground.repository';
import { VenueBlockRepository } from './repositories/venue-block.repository';
import { OwnerVenueService } from './services/owner-venue.service';
import { OwnerGroundService } from './services/owner-ground.service';
import { VenuePhotoService } from './services/venue-photo.service';
import { AdminVenueService } from './services/admin-venue.service';
import { PublicVenueService } from './services/public-venue.service';
import { ReviewService } from './services/review.service';
import { OwnerVenueController } from './controllers/owner-venue.controller';
import { OwnerGroundController } from './controllers/owner-ground.controller';
import { AdminVenueController } from './controllers/admin-venue.controller';
import { PublicVenueController } from './controllers/public-venue.controller';
import { PublicReviewController } from './controllers/public-review.controller';
import { PlayerReviewController } from './controllers/player-review.controller';
import { MetaController } from './controllers/meta.controller';
import { PricingModule } from '../pricing/pricing.module';
import { BookingsModule } from '../bookings/bookings.module';
import { TenantsModule } from '../tenants/tenants.module';
import { AdminModule } from '../admin/admin.module';
import { StorageModule } from '../storage/storage.module';
import { AvailabilityModule } from '../availability/availability.module';
import { UsersModule } from '../users/users.module';
import { RedisService } from '../../database/redis.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Venue.name, schema: VenueSchema },
      { name: Ground.name, schema: GroundSchema },
      { name: VenueBlock.name, schema: VenueBlockSchema },
      { name: Review.name, schema: ReviewSchema },
      { name: Tenant.name, schema: TenantSchema },
      { name: PricingRule.name, schema: PricingRuleSchema },
    ]),
    forwardRef(() => PricingModule),
    forwardRef(() => BookingsModule),
    forwardRef(() => TenantsModule),
    forwardRef(() => AdminModule),
    forwardRef(() => StorageModule),
    forwardRef(() => AvailabilityModule),
    forwardRef(() => UsersModule),
  ],
  controllers: [
    OwnerVenueController,
    OwnerGroundController,
    AdminVenueController,
    PublicVenueController,
    PublicReviewController,
    PlayerReviewController,
    MetaController,
  ],
  providers: [
    VenueRepository,
    GroundRepository,
    VenueBlockRepository,
    OwnerVenueService,
    OwnerGroundService,
    VenuePhotoService,
    AdminVenueService,
    PublicVenueService,
    ReviewService,
    RedisService,
  ],
  exports: [
    VenueRepository,
    GroundRepository,
    VenueBlockRepository,
    OwnerVenueService,
    OwnerGroundService,
    PublicVenueService,
    ReviewService,
    MongooseModule,
  ],
})
export class VenuesModule {}
