export interface CreateOrderParams {
  amountPaise: number;
  currency: string;
  receipt: string;
  notes?: Record<string, string>;
}

export interface GatewayOrderResult {
  orderId: string;
  amountPaise: number;
  currency: string;
  status: string;
  keyId: string;
}

export interface GatewayPaymentResult {
  paymentId: string;
  orderId: string;
  amountPaise: number;
  currency: string;
  status: 'captured' | 'failed' | 'authorized' | 'refunded';
  method?: string;
  feePaise?: number;
  taxPaise?: number;
  capturedAt?: Date;
  email?: string;
  contact?: string;
}

export interface CreateRefundParams {
  paymentId: string;
  amountPaise: number;
  reverse_all?: boolean;
  speed?: 'normal' | 'optimum';
  receipt?: string;
  notes?: Record<string, string>;
}

export interface GatewayRefundResult {
  refundId: string;
  paymentId: string;
  amountPaise: number;
  status: 'processed' | 'pending' | 'failed';
  speed?: string;
  arn?: string;
}

export interface CreateTransferParams {
  paymentId: string;
  linkedAccountId: string;
  amountPaise: number;
  currency: string;
  onHold?: boolean;
  holdUntil?: Date;
  notes?: Record<string, string>;
}

export interface GatewayTransferResult {
  transferId: string;
  paymentId: string;
  linkedAccountId: string;
  amountPaise: number;
  status: 'processed' | 'pending' | 'failed';
  onHold?: boolean;
  feesPaise?: number;
  taxPaise?: number;
}

export interface ModifyHoldParams {
  onHold: boolean;
  holdUntil?: Date;
}

export interface ReverseTransferParams {
  amountPaise?: number;
  reverseAll?: boolean;
  notes?: Record<string, string>;
}

export interface GatewayReversalResult {
  reversalId: string;
  transferId: string;
  amountPaise: number;
  currency: string;
}

export const PAYMENT_GATEWAY_PORT = 'PAYMENT_GATEWAY_PORT';
export const REFUND_PORT = 'REFUND_PORT';
export const TRANSFER_PORT = 'TRANSFER_PORT';

export interface PaymentGatewayPort {
  createOrder(params: CreateOrderParams): Promise<GatewayOrderResult>;
  fetchPayment(paymentId: string): Promise<GatewayPaymentResult>;
  fetchOrderPayments?(orderId: string): Promise<GatewayPaymentResult[]>;
  capturePayment?(
    paymentId: string,
    amountPaise: number,
    currency?: string,
  ): Promise<GatewayPaymentResult>;
  verifyPaymentSignature?(orderId: string, paymentId: string, signature: string): boolean;
  verifyWebhookSignature(body: string, signature: string): boolean;
  getKeyId?(): string;
  getMode?(): 'mock' | 'live';
  setMockPayment?(paymentId: string, payment: GatewayPaymentResult): void;
}

export interface RefundPort {
  createRefund(params: CreateRefundParams): Promise<GatewayRefundResult>;
}

export interface TransferPort {
  createTransfer(params: CreateTransferParams): Promise<GatewayTransferResult>;
  modifyHold(
    transferId: string,
    params: ModifyHoldParams,
  ): Promise<{ success: boolean; onHold: boolean }>;
  reverseTransfer(
    transferId: string,
    params: ReverseTransferParams,
  ): Promise<GatewayReversalResult>;
}
