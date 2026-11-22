import { Injectable, Logger } from '@nestjs/common';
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
} from '../ports/payment-gateway.port';

@Injectable()
export class MockPaymentGatewayService implements PaymentGatewayPort, RefundPort, TransferPort {
  private readonly logger = new Logger(MockPaymentGatewayService.name);

  async createOrder(params: CreateOrderParams): Promise<GatewayOrderResult> {
    const orderId = `order_mock_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    this.logger.log(
      `[MockPaymentGateway] Created order: ${orderId} for ${params.amountPaise} paise`,
    );
    return {
      orderId,
      amountPaise: params.amountPaise,
      currency: params.currency || 'INR',
      status: 'created',
      keyId: 'rzp_test_mock_key_123',
    };
  }

  async fetchPayment(paymentId: string): Promise<GatewayPaymentResult> {
    return {
      paymentId,
      orderId: `order_mock_${paymentId}`,
      amountPaise: 100000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
    };
  }

  verifyWebhookSignature(_body: string, signature: string): boolean {
    return signature !== 'invalid_signature';
  }

  async createRefund(params: CreateRefundParams): Promise<GatewayRefundResult> {
    const refundId = `rfnd_mock_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    this.logger.log(
      `[MockPaymentGateway] Created refund: ${refundId} on payment ${params.paymentId} for ${params.amountPaise} paise`,
    );
    return {
      refundId,
      paymentId: params.paymentId,
      amountPaise: params.amountPaise,
      status: 'processed',
    };
  }

  async createTransfer(params: CreateTransferParams): Promise<GatewayTransferResult> {
    const transferId = `trf_mock_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    this.logger.log(
      `[MockPaymentGateway] Created transfer: ${transferId} to ${params.linkedAccountId} for ${params.amountPaise} paise`,
    );
    return {
      transferId,
      paymentId: params.paymentId,
      linkedAccountId: params.linkedAccountId,
      amountPaise: params.amountPaise,
      status: 'processed',
    };
  }
}
