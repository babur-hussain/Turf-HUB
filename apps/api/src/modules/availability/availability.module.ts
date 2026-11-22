import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Slot, SlotSchema } from './schemas/slot.schema';
import { Ground, GroundSchema } from '../venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../venues/schemas/venue.schema';
import { SlotRepository } from './repositories/slot.repository';
import { SlotJobsService } from './services/slot-jobs.service';
import { VenuesModule } from '../venues/venues.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Slot.name, schema: SlotSchema },
      { name: Ground.name, schema: GroundSchema },
      { name: Venue.name, schema: VenueSchema },
    ]),
    forwardRef(() => VenuesModule),
  ],
  providers: [SlotRepository, SlotJobsService],
  exports: [SlotRepository, SlotJobsService, MongooseModule],
})
export class AvailabilityModule {}
