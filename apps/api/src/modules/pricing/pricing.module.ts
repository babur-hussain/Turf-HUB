import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PricingRule, PricingRuleSchema } from './schemas/pricing-rule.schema';
import { Ground, GroundSchema } from '../venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../venues/schemas/venue.schema';
import { PricingRuleRepository } from './repositories/pricing-rule.repository';
import { PricingHelper } from './helpers/pricing.helper';
import { PricingCoverageService } from './services/pricing-coverage.service';
import { OwnerPricingService } from './services/owner-pricing.service';
import { OwnerPricingController } from './controllers/owner-pricing.controller';
import { VenuesModule } from '../venues/venues.module';
import { AdminModule } from '../admin/admin.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: PricingRule.name, schema: PricingRuleSchema },
      { name: Ground.name, schema: GroundSchema },
      { name: Venue.name, schema: VenueSchema },
    ]),
    forwardRef(() => VenuesModule),
    forwardRef(() => AdminModule),
  ],
  controllers: [OwnerPricingController],
  providers: [PricingRuleRepository, PricingHelper, PricingCoverageService, OwnerPricingService],
  exports: [
    PricingRuleRepository,
    PricingHelper,
    PricingCoverageService,
    OwnerPricingService,
    MongooseModule,
  ],
})
export class PricingModule {}
