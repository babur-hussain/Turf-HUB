import { Module, forwardRef } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Booking, BookingSchema } from './schemas/booking.schema';
import { BookingRepository } from './repositories/booking.repository';
import { BookingService } from './services/booking.service';
import { BookingStateMachine } from './services/booking-state-machine.service';
import { BookingCheckinService } from './services/booking-checkin.service';
import { BookingJobsService } from './services/booking-jobs.service';
import { PlayerBookingController } from './controllers/player-booking.controller';
import { OwnerBookingController } from './controllers/owner-booking.controller';
import { AdminBookingController } from './controllers/admin-booking.controller';
import { DevSimulationController } from './controllers/dev-simulation.controller';
import { AvailabilityModule } from '../availability/availability.module';
import { VenuesModule } from '../venues/venues.module';
import { TenantsModule } from '../tenants/tenants.module';
import { UsersModule } from '../users/users.module';
import { PaymentsModule } from '../payments/payments.module';
import { AdminModule } from '../admin/admin.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ScoringModule } from '../scoring/scoring.module';

const isProduction = process.env.NODE_ENV === 'production';

@Module({
  imports: [
    ConfigModule,
    MongooseModule.forFeature([{ name: Booking.name, schema: BookingSchema }]),
    forwardRef(() => AvailabilityModule),
    forwardRef(() => VenuesModule),
    forwardRef(() => TenantsModule),
    forwardRef(() => UsersModule),
    forwardRef(() => PaymentsModule),
    forwardRef(() => AdminModule),
    forwardRef(() => NotificationsModule),
    forwardRef(() => ScoringModule),
  ],
  controllers: [
    PlayerBookingController,
    OwnerBookingController,
    AdminBookingController,
    ...(!isProduction ? [DevSimulationController] : []),
  ],
  providers: [
    BookingRepository,
    BookingService,
    BookingStateMachine,
    BookingCheckinService,
    BookingJobsService,
  ],
  exports: [
    BookingRepository,
    BookingService,
    BookingStateMachine,
    BookingCheckinService,
    BookingJobsService,
    MongooseModule,
  ],
})
export class BookingsModule {}
