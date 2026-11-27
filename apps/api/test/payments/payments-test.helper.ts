import mongoose from 'mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ConfigService } from '@nestjs/config';
import { setupTestDb } from '../test-db.helper';
import { Transfer, TransferSchema } from '../../src/modules/payments/schemas/transfer.schema';
import {
  LedgerEntry,
  LedgerEntrySchema,
} from '../../src/modules/payments/schemas/ledger-entry.schema';
import {
  ReconciliationRun,
  ReconciliationRunSchema,
} from '../../src/modules/payments/schemas/reconciliation-run.schema';
import {
  MonthlyStatement,
  MonthlyStatementSchema,
} from '../../src/modules/payments/schemas/monthly-statement.schema';
import { Invoice, InvoiceSchema } from '../../src/modules/payments/schemas/invoice.schema';
import { Counter, CounterSchema } from '../../src/modules/payments/schemas/counter.schema';
import { Payment, PaymentSchema } from '../../src/modules/payments/schemas/payment.schema';
import { Refund, RefundSchema } from '../../src/modules/payments/schemas/refund.schema';
import { Booking, BookingSchema } from '../../src/modules/bookings/schemas/booking.schema';
import { Tenant, TenantSchema } from '../../src/modules/tenants/schemas/tenant.schema';
import { User, UserSchema } from '../../src/modules/users/schemas/user.schema';
import { Slot, SlotSchema } from '../../src/modules/availability/schemas/slot.schema';
import { Ground, GroundSchema } from '../../src/modules/venues/schemas/ground.schema';
import { Venue, VenueSchema } from '../../src/modules/venues/schemas/venue.schema';
import {
  PricingRule,
  PricingRuleSchema,
} from '../../src/modules/pricing/schemas/pricing-rule.schema';
import { RazorpayService } from '../../src/modules/payments/razorpay/razorpay.service';
import { MockPaymentGatewayService } from '../../src/modules/payments/mock/mock-payment-gateway.service';
import { RazorpayPaymentGatewayService } from '../../src/modules/payments/services/razorpay-payment-gateway.service';
import { LedgerService } from '../../src/modules/payments/services/ledger.service';
import { TransferService } from '../../src/modules/payments/services/transfer.service';
import { PaymentCaptureService } from '../../src/modules/payments/services/payment-capture.service';
import { RefundSagaService } from '../../src/modules/payments/services/refund-saga.service';
import { InvoiceGeneratorService } from '../../src/modules/payments/services/invoice-generator.service';
import { StatementService } from '../../src/modules/payments/services/statement.service';
import { ReconciliationService } from '../../src/modules/payments/services/reconciliation.service';
import { RazorpayWebhookProcessor } from '../../src/modules/payments/webhooks/razorpay-webhook.processor';
import { TenantRepository } from '../../src/modules/tenants/repositories/tenant.repository';
import { BookingService } from '../../src/modules/bookings/services/booking.service';
import { BookingRepository } from '../../src/modules/bookings/repositories/booking.repository';
import { SlotRepository } from '../../src/modules/availability/repositories/slot.repository';
import { BookingQuoteService } from '../../src/modules/availability/services/booking-quote.service';
import { TenantReadinessService } from '../../src/modules/tenants/services/tenant-readiness.service';
import { BookingStateMachine } from '../../src/modules/bookings/services/booking-state-machine.service';
import { BookingCheckinService } from '../../src/modules/bookings/services/booking-checkin.service';
import { OwnerPayoutsController } from '../../src/modules/payments/controllers/owner-payouts.controller';
import { AdminFinanceController } from '../../src/modules/payments/controllers/admin-finance.controller';

export async function setupPaymentsTestContext(customConfig: Record<string, any> = {}) {
  const connection = await setupTestDb();

  const transferModel: mongoose.Model<any> =
    mongoose.models[Transfer.name] || mongoose.model(Transfer.name, TransferSchema);
  const ledgerModel: mongoose.Model<any> =
    mongoose.models[LedgerEntry.name] || mongoose.model(LedgerEntry.name, LedgerEntrySchema);
  const runModel: mongoose.Model<any> =
    mongoose.models[ReconciliationRun.name] ||
    mongoose.model(ReconciliationRun.name, ReconciliationRunSchema);
  const statementModel: mongoose.Model<any> =
    mongoose.models[MonthlyStatement.name] ||
    mongoose.model(MonthlyStatement.name, MonthlyStatementSchema);
  const invoiceModel: mongoose.Model<any> =
    mongoose.models[Invoice.name] || mongoose.model(Invoice.name, InvoiceSchema);
  const counterModel: mongoose.Model<any> =
    mongoose.models[Counter.name] || mongoose.model(Counter.name, CounterSchema);
  const paymentModel: mongoose.Model<any> =
    mongoose.models[Payment.name] || mongoose.model(Payment.name, PaymentSchema);
  const refundModel: mongoose.Model<any> =
    mongoose.models[Refund.name] || mongoose.model(Refund.name, RefundSchema);
  const bookingModel: mongoose.Model<any> =
    mongoose.models[Booking.name] || mongoose.model(Booking.name, BookingSchema);
  const tenantModel: mongoose.Model<any> =
    mongoose.models[Tenant.name] || mongoose.model(Tenant.name, TenantSchema);
  const userModel: mongoose.Model<any> =
    mongoose.models[User.name] || mongoose.model(User.name, UserSchema);
  const slotModel: mongoose.Model<any> =
    mongoose.models[Slot.name] || mongoose.model(Slot.name, SlotSchema);
  const groundModel: mongoose.Model<any> =
    mongoose.models[Ground.name] || mongoose.model(Ground.name, GroundSchema);
  const venueModel: mongoose.Model<any> =
    mongoose.models[Venue.name] || mongoose.model(Venue.name, VenueSchema);
  const pricingRuleModel: mongoose.Model<any> =
    mongoose.models[PricingRule.name] || mongoose.model(PricingRule.name, PricingRuleSchema);

  process.env.RAZORPAY_MODE = customConfig.RAZORPAY_MODE || 'mock';
  process.env.PAYMENTS_MODE = customConfig.PAYMENTS_MODE || 'mock';

  const configService = new ConfigService({
    RAZORPAY_MODE: 'mock',
    PAYMENTS_MODE: 'mock',
    PAYMENTS_ENABLED: true,
    ROUTE_FEE_BPS: 25,
    GST_RATE_BPS: 1800,
    PLATFORM_FEE_GST_MODE: 'INCLUSIVE',
    PLATFORM_FEE_SAC_CODE: '998599',
    GATEWAY_FEE_POLICY_DEFAULT: 'OWNER_BEARS',
    RAZORPAY_WEBHOOK_SECRET: 'test_webhook_secret_primary',
    RAZORPAY_WEBHOOK_SECRET_PREVIOUS: 'test_webhook_secret_prev',
    ...customConfig,
  });

  const eventEmitter = new EventEmitter2();
  const razorpayService = new RazorpayService(configService);
  const mockGateway = new MockPaymentGatewayService();
  const rzpGateway = new RazorpayPaymentGatewayService(razorpayService, configService);
  const activeGateway =
    configService.get('PAYMENTS_MODE') === 'razorpay' ? rzpGateway : mockGateway;

  const ledgerService = new LedgerService(ledgerModel as any);
  const transferService = new TransferService(
    transferModel as any,
    bookingModel as any,
    paymentModel as any,
    activeGateway,
    ledgerService,
    configService,
  );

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

  const refundSagaService = new RefundSagaService(
    refundModel as any,
    transferModel as any,
    paymentModel as any,
    bookingModel as any,
    tenantModel as any,
    activeGateway,
    activeGateway,
    ledgerService,
    transferService,
  );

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
    activeGateway,
    activeGateway,
    connection as any,
    refundSagaService,
  );

  const paymentCaptureService = new PaymentCaptureService(
    paymentModel as any,
    bookingModel as any,
    tenantModel as any,
    slotModel as any,
    activeGateway,
    activeGateway,
    bookingService,
    ledgerService,
    transferService,
    configService,
  );

  const invoiceGenerator = new InvoiceGeneratorService(
    invoiceModel as any,
    counterModel as any,
    tenantModel as any,
    configService,
  );

  const statementService = new StatementService(
    statementModel as any,
    ledgerModel as any,
    bookingModel as any,
    invoiceGenerator,
  );

  const reconciliationService = new ReconciliationService(
    runModel as any,
    paymentModel as any,
    bookingModel as any,
    activeGateway,
    paymentCaptureService,
    ledgerService,
  );

  const tenantRepo = new TenantRepository(tenantModel as any);
  const webhookProcessor = new RazorpayWebhookProcessor(
    tenantRepo,
    eventEmitter,
    paymentModel as any,
    transferModel as any,
    refundModel as any,
    bookingModel as any,
    ledgerService,
    paymentCaptureService,
    bookingService,
  );

  const ownerController = new OwnerPayoutsController(
    transferModel as any,
    invoiceModel as any,
    bookingModel as any,
    statementService,
  );

  const adminController = new AdminFinanceController(
    paymentModel as any,
    transferModel as any,
    refundModel as any,
    runModel as any,
    bookingModel as any,
    tenantModel as any,
    transferService,
    paymentCaptureService,
    refundSagaService,
    reconciliationService,
    activeGateway,
  );

  return {
    connection,
    transferModel,
    ledgerModel,
    runModel,
    statementModel,
    invoiceModel,
    counterModel,
    paymentModel,
    refundModel,
    bookingModel,
    tenantModel,
    userModel,
    slotModel,
    groundModel,
    venueModel,
    pricingRuleModel,
    configService,
    eventEmitter,
    razorpayService,
    mockGateway,
    rzpGateway,
    ledgerService,
    transferService,
    paymentCaptureService,
    refundSagaService,
    invoiceGenerator,
    statementService,
    reconciliationService,
    webhookProcessor,
    bookingService,
    ownerController,
    adminController,
  };
}
