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
import { CheckoutTokenService } from './services/checkout-token.service';
import { AvailabilityModule } from '../availability/availability.module';
import { VenuesModule } from '../venues/venues.module';
import { TenantsModule } from '../tenants/tenants.module';
import { UsersModule } from '../users/users.module';
import { PaymentsModule } from '../payments/payments.module';
import { AdminModule } from '../admin/admin.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ScoringModule } from '../scoring/scoring.module';
import { PricingModule } from '../pricing/pricing.module';
import { Coupon, CouponSchema } from '../pricing/schemas/coupon.schema';

const allowPaymentSimulation =
  process.env.NODE_ENV !== 'production' &&
  process.env.PAYMENTS_MODE !== 'razorpay' &&
  process.env.RAZORPAY_MODE !== 'live' &&
  process.env.ENABLE_PAYMENT_SIMULATION === 'true';

@Module({
  imports: [
    ConfigModule,
    MongooseModule.forFeature([
      { name: Booking.name, schema: BookingSchema },
      { name: Coupon.name, schema: CouponSchema },
    ]),
    forwardRef(() => AvailabilityModule),
    forwardRef(() => VenuesModule),
    forwardRef(() => TenantsModule),
    forwardRef(() => UsersModule),
    forwardRef(() => PaymentsModule),
    forwardRef(() => AdminModule),
    forwardRef(() => NotificationsModule),
    forwardRef(() => ScoringModule),
    forwardRef(() => PricingModule),
  ],
  controllers: [
    PlayerBookingController,
    OwnerBookingController,
    AdminBookingController,
    ...(allowPaymentSimulation ? [DevSimulationController] : []),
  ],
  providers: [
    BookingRepository,
    BookingService,
    BookingStateMachine,
    BookingCheckinService,
    BookingJobsService,
    CheckoutTokenService,
  ],
  exports: [
    BookingRepository,
    BookingService,
    BookingStateMachine,
    BookingCheckinService,
    BookingJobsService,
    CheckoutTokenService,
    MongooseModule,
  ],
})
export class BookingsModule {}
