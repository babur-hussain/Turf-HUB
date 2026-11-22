import { Module, Global } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { RazorpayModule } from './razorpay/razorpay.module';
import { RazorpayWebhookProcessor } from './webhooks/razorpay-webhook.processor';
import { RazorpayWebhookController } from './webhooks/razorpay-webhook.controller';
import { DevRazorpaySimulationController } from './razorpay/dev-simulation.controller';
import { WebhookEvent, WebhookEventSchema } from './schemas/webhook-event.schema';
import { Payment, PaymentSchema } from './schemas/payment.schema';
import { Refund, RefundSchema } from './schemas/refund.schema';
import { TenantsModule } from '../tenants/tenants.module';
import { MockPaymentGatewayService } from './mock/mock-payment-gateway.service';
import { PAYMENT_GATEWAY_PORT, REFUND_PORT, TRANSFER_PORT } from './ports/payment-gateway.port';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WebhookEvent.name, schema: WebhookEventSchema },
      { name: Payment.name, schema: PaymentSchema },
      { name: Refund.name, schema: RefundSchema },
    ]),
    RazorpayModule,
    TenantsModule,
  ],
  controllers: [RazorpayWebhookController, DevRazorpaySimulationController],
  providers: [
    RazorpayWebhookProcessor,
    MockPaymentGatewayService,
    {
      provide: PAYMENT_GATEWAY_PORT,
      useExisting: MockPaymentGatewayService,
    },
    {
      provide: REFUND_PORT,
      useExisting: MockPaymentGatewayService,
    },
    {
      provide: TRANSFER_PORT,
      useExisting: MockPaymentGatewayService,
    },
  ],
  exports: [
    RazorpayModule,
    RazorpayWebhookProcessor,
    MockPaymentGatewayService,
    PAYMENT_GATEWAY_PORT,
    REFUND_PORT,
    TRANSFER_PORT,
    MongooseModule,
  ],
})
export class PaymentsModule {}
