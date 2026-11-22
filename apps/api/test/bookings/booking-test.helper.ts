import mongoose from 'mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ConfigService } from '@nestjs/config';
import { setupTestDb } from '../test-db.helper';
import { Booking, BookingSchema } from '../../src/modules/bookings/schemas/booking.schema';
import { Slot, SlotSchema } from '../../src/modules/availability/schemas/slot.schema';
import { Ground, GroundSchema } from '../../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../../src/modules/venues/schemas/venue.schema';
import { Tenant, TenantSchema } from '../../src/modules/tenants/schemas/tenant.schema';
import { User, UserSchema } from '../../src/modules/users/schemas/user.schema';
import { Payment, PaymentSchema } from '../../src/modules/payments/schemas/payment.schema';
import { Refund, RefundSchema } from '../../src/modules/payments/schemas/refund.schema';
import {
  PricingRule,
  PricingRuleSchema,
} from '../../src/modules/pricing/schemas/pricing-rule.schema';
import { BookingRepository } from '../../src/modules/bookings/repositories/booking.repository';
import { SlotRepository } from '../../src/modules/availability/repositories/slot.repository';
import { BookingQuoteService } from '../../src/modules/availability/services/booking-quote.service';
import { TenantReadinessService } from '../../src/modules/tenants/services/tenant-readiness.service';
import { BookingStateMachine } from '../../src/modules/bookings/services/booking-state-machine.service';
import { BookingCheckinService } from '../../src/modules/bookings/services/booking-checkin.service';
import { BookingJobsService } from '../../src/modules/bookings/services/booking-jobs.service';
import { BookingService } from '../../src/modules/bookings/services/booking.service';
import { MockPaymentGatewayService } from '../../src/modules/payments/mock/mock-payment-gateway.service';
import { PlayerBookingController } from '../../src/modules/bookings/controllers/player-booking.controller';
import { OwnerBookingController } from '../../src/modules/bookings/controllers/owner-booking.controller';
import { DevSimulationController } from '../../src/modules/bookings/controllers/dev-simulation.controller';

export async function setupBookingTestContext() {
  const connection = await setupTestDb();

  const bookingModel = mongoose.models[Booking.name] || mongoose.model(Booking.name, BookingSchema);
  const slotModel = mongoose.models[Slot.name] || mongoose.model(Slot.name, SlotSchema);
  const groundModel = mongoose.models[Ground.name] || mongoose.model(Ground.name, GroundSchema);
  const venueModel = mongoose.models[Venue.name] || mongoose.model(Venue.name, VenueSchema);
  const tenantModel = mongoose.models[Tenant.name] || mongoose.model(Tenant.name, TenantSchema);
  const userModel = mongoose.models[User.name] || mongoose.model(User.name, UserSchema);
  const paymentModel = mongoose.models[Payment.name] || mongoose.model(Payment.name, PaymentSchema);
  const refundModel = mongoose.models[Refund.name] || mongoose.model(Refund.name, RefundSchema);
  const pricingRuleModel =
    mongoose.models[PricingRule.name] || mongoose.model(PricingRule.name, PricingRuleSchema);

  const eventEmitter = new EventEmitter2();
  const configService = new ConfigService();
  const mockGateway = new MockPaymentGatewayService();

  const slotRepo = new SlotRepository(slotModel as any, groundModel as any, venueModel as any);
  const bookingRepo = new BookingRepository(bookingModel as any);
  const readinessService = new TenantReadinessService(tenantModel as any);
  const quoteService = new BookingQuoteService(
    slotModel as any,
    groundModel as any,
    venueModel as any,
    tenantModel as any,
    pricingRuleModel as any,
    readinessService,
  );
  const stateMachine = new BookingStateMachine(eventEmitter);
  const checkinService = new BookingCheckinService(configService);

  const bookingService = new BookingService(
    bookingModel as any,
    slotModel as any,
    groundModel as any,
    venueModel as any,
    userModel as any,
    paymentModel as any,
    refundModel as any,
    bookingRepo,
    slotRepo,
    quoteService,
    stateMachine,
    checkinService,
    mockGateway,
    mockGateway,
    connection as any,
  );

  const jobsService = new BookingJobsService(
    bookingRepo,
    bookingService,
    stateMachine,
    eventEmitter,
    configService,
  );

  const playerController = new PlayerBookingController(bookingService);
  const ownerController = new OwnerBookingController(bookingService);
  const devController = new DevSimulationController(bookingService);

  return {
    connection,
    bookingModel: bookingModel as mongoose.Model<any>,
    slotModel: slotModel as mongoose.Model<any>,
    groundModel: groundModel as mongoose.Model<any>,
    venueModel: venueModel as mongoose.Model<any>,
    tenantModel: tenantModel as mongoose.Model<any>,
    userModel: userModel as mongoose.Model<any>,
    paymentModel: paymentModel as mongoose.Model<any>,
    refundModel: refundModel as mongoose.Model<any>,
    pricingRuleModel: pricingRuleModel as mongoose.Model<any>,
    eventEmitter,
    configService,
    mockGateway,
    slotRepo,
    bookingRepo,
    quoteService,
    stateMachine,
    checkinService,
    bookingService,
    jobsService,
    playerController,
    ownerController,
    devController,
  };
}
