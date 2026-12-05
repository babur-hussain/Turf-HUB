import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  PaymentGatewayPort,
  RefundPort,
  TransferPort,
  CreateOrderParams,
  GatewayOrderResult,
  GatewayPaymentResult,
  CreateRefundParams,
  GatewayRefundResult,
  CreateTransferParams,
  GatewayTransferResult,
  ModifyHoldParams,
  ReverseTransferParams,
  GatewayReversalResult,
} from '../ports/payment-gateway.port';
import { RazorpayService } from '../razorpay/razorpay.service';

@Injectable()
export class RazorpayPaymentGatewayService implements PaymentGatewayPort, RefundPort, TransferPort {
  constructor(
    private readonly razorpayService: RazorpayService,
    private readonly config: ConfigService,
  ) {}

  private checkKillSwitch(): void {
    const enabled = this.config.get<boolean>('PAYMENTS_ENABLED');
    if (enabled === false) {
      throw new ServiceUnavailableException({
        code: 'PAYMENTS_DISABLED',
        message: 'Checkout and new payments are temporarily disabled by platform administration.',
      });
    }
  }

  async createOrder(params: CreateOrderParams): Promise<GatewayOrderResult> {
    this.checkKillSwitch();
    return this.razorpayService.createOrder(params);
  }

  async fetchPayment(paymentId: string): Promise<GatewayPaymentResult> {
    return this.razorpayService.fetchPayment(paymentId);
  }

  async fetchOrderPayments(orderId: string): Promise<GatewayPaymentResult[]> {
    return this.razorpayService.fetchOrderPayments(orderId);
  }

  async capturePayment(
    paymentId: string,
    amountPaise: number,
    currency = 'INR',
  ): Promise<GatewayPaymentResult> {
    return this.razorpayService.capturePayment(paymentId, amountPaise, currency);
  }

  verifyPaymentSignature(orderId: string, paymentId: string, signature: string): boolean {
    return this.razorpayService.verifyPaymentSignature(orderId, paymentId, signature);
  }

  verifyWebhookSignature(body: string, signature: string): boolean {
    return this.razorpayService.verifyWebhookSignature(body, signature);
  }

  async createRefund(params: CreateRefundParams): Promise<GatewayRefundResult> {
    return this.razorpayService.createRefund(params);
  }

  async createTransfer(params: CreateTransferParams): Promise<GatewayTransferResult> {
    return this.razorpayService.createTransfer(params.paymentId, params);
  }

  async modifyHold(
    transferId: string,
    params: ModifyHoldParams,
  ): Promise<{ success: boolean; onHold: boolean }> {
    return this.razorpayService.modifyHold(transferId, params);
  }

  async reverseTransfer(
    transferId: string,
    params: ReverseTransferParams,
  ): Promise<GatewayReversalResult> {
    return this.razorpayService.reverseTransfer(transferId, params);
  }

  setMockPayment(paymentId: string, payment: GatewayPaymentResult): void {
    if (this.getMode() !== 'mock') {
      throw new ServiceUnavailableException({
        code: 'MOCK_PAYMENT_FORBIDDEN',
        message: 'setMockPayment is disallowed outside mock mode.',
      });
    }
    this.razorpayService.setMockPayment(paymentId, payment);
  }

  getMode(): 'mock' | 'live' {
    return this.razorpayService.getMode() === 'mock' && process.env.NODE_ENV !== 'production'
      ? 'mock'
      : 'live';
  }

  getKeyId(): string {
    return this.razorpayService.getKeyId();
  }
}
