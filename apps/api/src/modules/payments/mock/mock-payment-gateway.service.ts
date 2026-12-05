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
  ModifyHoldParams,
  ReverseTransferParams,
  GatewayReversalResult,
} from '../ports/payment-gateway.port';

@Injectable()
export class MockPaymentGatewayService implements PaymentGatewayPort, RefundPort, TransferPort {
  private readonly logger = new Logger(MockPaymentGatewayService.name);

  private readonly orders = new Map<string, GatewayOrderResult>();
  private readonly payments = new Map<string, GatewayPaymentResult>();
  private readonly transfers = new Map<string, GatewayTransferResult>();
  private readonly refunds = new Map<string, GatewayRefundResult>();

  async createOrder(params: CreateOrderParams): Promise<GatewayOrderResult> {
    const orderId = `order_mock_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const result: GatewayOrderResult = {
      orderId,
      amountPaise: params.amountPaise,
      currency: params.currency || 'INR',
      status: 'created',
      keyId: 'rzp_test_mock_key_123',
    };
    this.orders.set(orderId, result);
    this.logger.log(
      `[MockPaymentGateway] Created order: ${orderId} for ${params.amountPaise} paise`,
    );
    return result;
  }

  async fetchPayment(paymentId: string): Promise<GatewayPaymentResult> {
    if (this.payments.has(paymentId)) {
      return this.payments.get(paymentId)!;
    }
    return {
      paymentId,
      orderId: `order_mock_${paymentId}`,
      amountPaise: 200000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
      feePaise: 4000,
      taxPaise: 720,
      capturedAt: new Date(),
    };
  }

  setMockPayment(paymentId: string, payment: GatewayPaymentResult) {
    this.payments.set(paymentId, payment);
  }

  verifyWebhookSignature(_body: string, signature: string): boolean {
    return signature !== 'invalid_signature';
  }

  verifyPaymentSignature(_orderId: string, _paymentId: string, signature: string): boolean {
    return Boolean(signature) && signature !== 'invalid_signature';
  }

  getMode(): 'mock' | 'live' {
    return 'mock';
  }

  async fetchOrderPayments(orderId: string): Promise<GatewayPaymentResult[]> {
    return Array.from(this.payments.values()).filter(p => p.orderId === orderId);
  }

  async capturePayment(
    paymentId: string,
    amountPaise: number,
    currency = 'INR',
  ): Promise<GatewayPaymentResult> {
    const existing = this.payments.get(paymentId);
    const updated: GatewayPaymentResult = {
      paymentId,
      orderId: existing?.orderId || `order_mock_${paymentId}`,
      amountPaise: existing?.amountPaise ?? amountPaise,
      currency: existing?.currency || currency,
      status: 'captured',
      method: existing?.method || 'upi',
      feePaise: existing?.feePaise ?? 0,
      taxPaise: existing?.taxPaise ?? 0,
      capturedAt: new Date(),
    };
    this.payments.set(paymentId, updated);
    return updated;
  }

  async createRefund(params: CreateRefundParams): Promise<GatewayRefundResult> {
    const refundId = `rfnd_mock_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const result: GatewayRefundResult = {
      refundId,
      paymentId: params.paymentId,
      amountPaise: params.amountPaise,
      status: 'processed',
      speed: params.speed || 'normal',
    };
    this.refunds.set(refundId, result);
    this.logger.log(
      `[MockPaymentGateway] Created refund: ${refundId} on payment ${params.paymentId} for ${params.amountPaise} paise`,
    );
    return result;
  }

  async createTransfer(params: CreateTransferParams): Promise<GatewayTransferResult> {
    const transferId = `trf_mock_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const result: GatewayTransferResult = {
      transferId,
      paymentId: params.paymentId,
      linkedAccountId: params.linkedAccountId,
      amountPaise: params.amountPaise,
      status: 'processed',
      onHold: params.onHold || false,
      feesPaise: Math.round(params.amountPaise * 0.0025),
      taxPaise: Math.round(params.amountPaise * 0.0025 * 0.18),
    };
    this.transfers.set(transferId, result);
    this.logger.log(
      `[MockPaymentGateway] Created transfer: ${transferId} to ${params.linkedAccountId} for ${params.amountPaise} paise (onHold=${params.onHold})`,
    );
    return result;
  }

  async modifyHold(
    transferId: string,
    params: ModifyHoldParams,
  ): Promise<{ success: boolean; onHold: boolean }> {
    const transfer = this.transfers.get(transferId);
    if (transfer) {
      transfer.onHold = params.onHold;
    }
    this.logger.log(
      `[MockPaymentGateway] Modified transfer hold: ${transferId} -> onHold=${params.onHold}`,
    );
    return { success: true, onHold: params.onHold };
  }

  async reverseTransfer(
    transferId: string,
    params: ReverseTransferParams,
  ): Promise<GatewayReversalResult> {
    const reversalId = `rev_mock_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    this.logger.log(
      `[MockPaymentGateway] Reversed transfer: ${transferId} for ${params.amountPaise} paise`,
    );
    return {
      reversalId,
      transferId,
      amountPaise: params.amountPaise || 0,
      currency: 'INR',
    };
  }
}
