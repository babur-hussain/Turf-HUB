import { Module, Global, forwardRef } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { RazorpayModule } from './razorpay/razorpay.module';
import { RazorpayWebhookProcessor } from './webhooks/razorpay-webhook.processor';
import { RazorpayWebhookController } from './webhooks/razorpay-webhook.controller';
import { DevRazorpaySimulationController } from './razorpay/dev-simulation.controller';
import { OwnerPayoutsController } from './controllers/owner-payouts.controller';
import { AdminFinanceController } from './controllers/admin-finance.controller';
import { WebhookEvent, WebhookEventSchema } from './schemas/webhook-event.schema';
import { Payment, PaymentSchema } from './schemas/payment.schema';
import { Refund, RefundSchema } from './schemas/refund.schema';
import { Transfer, TransferSchema } from './schemas/transfer.schema';
import { LedgerEntry, LedgerEntrySchema } from './schemas/ledger-entry.schema';
import { ReconciliationRun, ReconciliationRunSchema } from './schemas/reconciliation-run.schema';
import { MonthlyStatement, MonthlyStatementSchema } from './schemas/monthly-statement.schema';
import { Invoice, InvoiceSchema } from './schemas/invoice.schema';
import { Counter, CounterSchema } from './schemas/counter.schema';
import { Slot, SlotSchema } from '../availability/schemas/slot.schema';
import { Booking, BookingSchema } from '../bookings/schemas/booking.schema';
import { Tenant, TenantSchema } from '../tenants/schemas/tenant.schema';
import { TenantsModule } from '../tenants/tenants.module';
import { BookingsModule } from '../bookings/bookings.module';
import { MockPaymentGatewayService } from './mock/mock-payment-gateway.service';
import { RazorpayPaymentGatewayService } from './services/razorpay-payment-gateway.service';
import { LedgerService } from './services/ledger.service';
import { TransferService } from './services/transfer.service';
import { PaymentCaptureService } from './services/payment-capture.service';
import { RefundSagaService } from './services/refund-saga.service';
import { InvoiceGeneratorService } from './services/invoice-generator.service';
import { StatementService } from './services/statement.service';
import { ReconciliationService } from './services/reconciliation.service';
import { PAYMENT_GATEWAY_PORT, REFUND_PORT, TRANSFER_PORT } from './ports/payment-gateway.port';

const allowPaymentSimulation =
  process.env.NODE_ENV !== 'production' &&
  process.env.PAYMENTS_MODE !== 'razorpay' &&
  process.env.RAZORPAY_MODE !== 'live' &&
  process.env.ENABLE_PAYMENT_SIMULATION === 'true';

@Global()
@Module({
  imports: [
    ConfigModule,
    MongooseModule.forFeature([
      { name: WebhookEvent.name, schema: WebhookEventSchema },
      { name: Payment.name, schema: PaymentSchema },
      { name: Refund.name, schema: RefundSchema },
      { name: Transfer.name, schema: TransferSchema },
      { name: LedgerEntry.name, schema: LedgerEntrySchema },
      { name: ReconciliationRun.name, schema: ReconciliationRunSchema },
      { name: MonthlyStatement.name, schema: MonthlyStatementSchema },
      { name: Invoice.name, schema: InvoiceSchema },
      { name: Counter.name, schema: CounterSchema },
      { name: Slot.name, schema: SlotSchema },
      { name: Booking.name, schema: BookingSchema },
      { name: Tenant.name, schema: TenantSchema },
    ]),
    RazorpayModule,
    forwardRef(() => TenantsModule),
    forwardRef(() => BookingsModule),
  ],
  controllers: [
    RazorpayWebhookController,
    ...(allowPaymentSimulation ? [DevRazorpaySimulationController] : []),
    OwnerPayoutsController,
    AdminFinanceController,
  ],
  providers: [
    RazorpayWebhookProcessor,
    MockPaymentGatewayService,
    RazorpayPaymentGatewayService,
    LedgerService,
    TransferService,
    PaymentCaptureService,
    RefundSagaService,
    InvoiceGeneratorService,
    StatementService,
    ReconciliationService,
    {
      provide: PAYMENT_GATEWAY_PORT,
      useFactory: (
        config: ConfigService,
        mock: MockPaymentGatewayService,
        rzp: RazorpayPaymentGatewayService,
      ) => {
        const mode = config.get<string>('PAYMENTS_MODE');
        return mode === 'razorpay' ? rzp : mock;
      },
      inject: [ConfigService, MockPaymentGatewayService, RazorpayPaymentGatewayService],
    },
    {
      provide: REFUND_PORT,
      useFactory: (
        config: ConfigService,
        mock: MockPaymentGatewayService,
        rzp: RazorpayPaymentGatewayService,
      ) => {
        const mode = config.get<string>('PAYMENTS_MODE');
        return mode === 'razorpay' ? rzp : mock;
      },
      inject: [ConfigService, MockPaymentGatewayService, RazorpayPaymentGatewayService],
    },
    {
      provide: TRANSFER_PORT,
      useFactory: (
        config: ConfigService,
        mock: MockPaymentGatewayService,
        rzp: RazorpayPaymentGatewayService,
      ) => {
        const mode = config.get<string>('PAYMENTS_MODE');
        return mode === 'razorpay' ? rzp : mock;
      },
      inject: [ConfigService, MockPaymentGatewayService, RazorpayPaymentGatewayService],
    },
  ],
  exports: [
    RazorpayModule,
    RazorpayWebhookProcessor,
    MockPaymentGatewayService,
    RazorpayPaymentGatewayService,
    LedgerService,
    TransferService,
    PaymentCaptureService,
    RefundSagaService,
    InvoiceGeneratorService,
    StatementService,
    ReconciliationService,
    PAYMENT_GATEWAY_PORT,
    REFUND_PORT,
    TRANSFER_PORT,
    MongooseModule,
  ],
})
export class PaymentsModule {}
