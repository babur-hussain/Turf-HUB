import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Slot, SlotSchema } from './schemas/slot.schema';
import { SlotWaitlist, SlotWaitlistSchema } from './schemas/slot-waitlist.schema';
import { Ground, GroundSchema } from '../venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../venues/schemas/venue.schema';
import { Tenant, TenantSchema } from '../tenants/schemas/tenant.schema';
import { PricingRule, PricingRuleSchema } from '../pricing/schemas/pricing-rule.schema';
import { Booking, BookingSchema } from '../bookings/schemas/booking.schema';
import { SlotRepository } from './repositories/slot.repository';
import { SlotWaitlistRepository } from './repositories/slot-waitlist.repository';
import { SlotJobsService } from './services/slot-jobs.service';
import { SlotWaitlistService } from './services/slot-waitlist.service';
import { PublicSlotReader } from './services/public-slot-reader.service';
import { BookingQuoteService } from './services/booking-quote.service';
import { AvailabilityService } from './services/availability.service';
import { AvailabilityStreamService } from './services/availability-stream.service';
import { OwnerCalendarService } from './services/owner-calendar.service';
import { PublicAvailabilityController } from './controllers/public-availability.controller';
import { OwnerCalendarController } from './controllers/owner-calendar.controller';
import { SlotWaitlistController } from './controllers/slot-waitlist.controller';
import { VenuesModule } from '../venues/venues.module';
import { PricingModule } from '../pricing/pricing.module';
import { TenantsModule } from '../tenants/tenants.module';
import { UsersModule } from '../users/users.module';
import { AdminModule } from '../admin/admin.module';
import { DatabaseModule } from '../../database/database.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Slot.name, schema: SlotSchema },
      { name: SlotWaitlist.name, schema: SlotWaitlistSchema },
      { name: Ground.name, schema: GroundSchema },
      { name: Venue.name, schema: VenueSchema },
      { name: Tenant.name, schema: TenantSchema },
      { name: PricingRule.name, schema: PricingRuleSchema },
      { name: Booking.name, schema: BookingSchema },
    ]),
    forwardRef(() => VenuesModule),
    forwardRef(() => PricingModule),
    forwardRef(() => TenantsModule),
    forwardRef(() => UsersModule),
    forwardRef(() => AdminModule),
    DatabaseModule,
  ],
  controllers: [PublicAvailabilityController, OwnerCalendarController, SlotWaitlistController],
  providers: [
    SlotRepository,
    SlotWaitlistRepository,
    SlotJobsService,
    SlotWaitlistService,
    PublicSlotReader,
    BookingQuoteService,
    AvailabilityService,
    AvailabilityStreamService,
    OwnerCalendarService,
  ],
  exports: [
    SlotRepository,
    SlotWaitlistRepository,
    SlotJobsService,
    SlotWaitlistService,
    PublicSlotReader,
    BookingQuoteService,
    AvailabilityService,
    AvailabilityStreamService,
    OwnerCalendarService,
    MongooseModule,
  ],
})
export class AvailabilityModule {}
