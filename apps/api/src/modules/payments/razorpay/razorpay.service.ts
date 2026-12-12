import {
  Injectable,
  Logger,
  ForbiddenException,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { BusinessType, RazorpayOnboardingStatus } from '@turfhub/shared';
import {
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

export interface CreateLinkedAccountParams {
  tenantId: string;
  legalName: string;
  businessType: BusinessType;
  contactPhone: string;
  contactEmail: string;
  pan: string;
  gstin?: string;
  address: {
    line1?: string;
    city: string;
    state: string;
    pincode?: string;
  };
  bank: {
    accountNumber: string;
    ifsc: string;
    beneficiaryName: string;
  };
  stakeholder: {
    name: string;
    email: string;
    phone: string;
    pan?: string;
  };
  existingLinkedAccountId?: string;
}

export interface LinkedAccountResult {
  linkedAccountId: string;
  onboardingStatus: RazorpayOnboardingStatus;
}

@Injectable()
export class RazorpayService {
  private readonly logger = new Logger(RazorpayService.name);
  private readonly mode: 'live' | 'test' | 'mock';
  private readonly keyId?: string;
  private readonly keySecret?: string;
  private readonly webhookSecret?: string;
  private readonly webhookSecretPrevious?: string;

  // In-memory fake database for mock mode
  private readonly mockAccounts = new Map<
    string,
    {
      id: string;
      tenantId: string;
      legalName: string;
      businessType: string;
      status: RazorpayOnboardingStatus;
      bankLast4: string;
      panLast4: string;
    }
  >();

  private readonly mockOrders = new Map<string, GatewayOrderResult>();
  private readonly mockPayments = new Map<string, GatewayPaymentResult>();
  private readonly mockTransfers = new Map<string, GatewayTransferResult>();
  private readonly mockRefunds = new Map<string, GatewayRefundResult>();

  // Circuit breaker state
  private failureCount = 0;
  private lastFailureTime = 0;
  private readonly FAILURE_THRESHOLD = 5;
  private readonly RESET_TIMEOUT_MS = 30000;

  constructor(private readonly config: ConfigService) {
    this.mode = this.config.get<'live' | 'test' | 'mock'>('RAZORPAY_MODE') || 'mock';
    this.keyId = this.config.get<string>('RAZORPAY_KEY_ID');
    this.keySecret = this.config.get<string>('RAZORPAY_KEY_SECRET');
    this.webhookSecret = this.config.get<string>('RAZORPAY_WEBHOOK_SECRET');
    this.webhookSecretPrevious = this.config.get<string>('RAZORPAY_WEBHOOK_SECRET_PREVIOUS');

    this.logger.log(`RazorpayService initialized in '${this.mode}' mode`);
  }

  getMode(): string {
    return this.mode;
  }

  getKeyId(): string {
    return this.keyId || 'rzp_test_placeholder';
  }

  // --- Circuit Breaker Methods ---

  checkCircuitBreaker(): void {
    if (this.failureCount >= this.FAILURE_THRESHOLD) {
      if (Date.now() - this.lastFailureTime < this.RESET_TIMEOUT_MS) {
        throw new ServiceUnavailableException({
          code: 'PAYMENT_PROVIDER_UNAVAILABLE',
          message: 'Payment gateway circuit breaker open. Service temporarily throttled.',
        });
      }
      this.resetCircuitBreaker();
    }
  }

  tripCircuitBreaker(): void {
    this.failureCount = this.FAILURE_THRESHOLD;
    this.lastFailureTime = Date.now();
  }

  resetCircuitBreaker(): void {
    this.failureCount = 0;
    this.lastFailureTime = 0;
  }

  recordFailure(): void {
    this.failureCount++;
    this.lastFailureTime = Date.now();
  }

  // --- Signatures ---

  verifyWebhookSignature(rawBody: string | Buffer, signature: string): boolean {
    if (!signature) {
      return false;
    }
    const bodyString = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');

    // 1. Primary secret
    const primarySecret = this.webhookSecret || this.config.get<string>('RAZORPAY_WEBHOOK_SECRET');
    if (primarySecret && this.checkHmac(bodyString, signature, primarySecret)) {
      return true;
    }

    // 2. Previous secret (zero-downtime rotation)
    const prevSecret =
      this.webhookSecretPrevious || this.config.get<string>('RAZORPAY_WEBHOOK_SECRET_PREVIOUS');
    if (prevSecret && this.checkHmac(bodyString, signature, prevSecret)) {
      this.logger.warn('Webhook signature verified using previous secret (rotation in progress)');
      return true;
    }

    return false;
  }

  verifyPaymentSignature(orderId: string, paymentId: string, signature: string): boolean {
    const secret = this.keySecret || this.config.get<string>('RAZORPAY_KEY_SECRET');
    if (!secret || !signature || !orderId || !paymentId) {
      return false;
    }
    return this.checkHmac(`${orderId}|${paymentId}`, signature, secret);
  }

  private checkHmac(data: string, signature: string, secret: string): boolean {
    try {
      const expected = crypto.createHmac('sha256', secret).update(data).digest('hex');
      return crypto.timingSafeEqual(Buffer.from(signature, 'utf8'), Buffer.from(expected, 'utf8'));
    } catch {
      return false;
    }
  }

  // --- Linked Accounts (Route Onboarding) ---

  async createOrUpdateLinkedAccount(
    params: CreateLinkedAccountParams,
  ): Promise<LinkedAccountResult> {
    this.checkCircuitBreaker();

    if (this.mode === 'mock') {
      return this.mockCreateOrUpdate(params);
    }

    return this.liveCreateOrUpdate(params);
  }

  // --- Orders API ---

  async createOrder(params: CreateOrderParams): Promise<GatewayOrderResult> {
    this.checkCircuitBreaker();

    if (this.mode === 'mock') {
      const orderId = `order_mock_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const result: GatewayOrderResult = {
        orderId,
        amountPaise: params.amountPaise,
        currency: params.currency || 'INR',
        status: 'created',
        keyId: this.getKeyId(),
      };
      this.mockOrders.set(orderId, result);
      return result;
    }

    const payload = {
      amount: params.amountPaise,
      currency: params.currency || 'INR',
      receipt: params.receipt,
      notes: params.notes,
    };

    try {
      const data = await this.liveApiRequest<any>('/v1/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return {
        orderId: data.id,
        amountPaise: data.amount,
        currency: data.currency,
        status: data.status,
        keyId: this.getKeyId(),
      };
    } catch (err: any) {
      this.recordFailure();
      this.logger.error(`Razorpay createOrder failed: ${err.message}`);
      throw err;
    }
  }

  // --- Payments API ---

  async fetchPayment(paymentId: string): Promise<GatewayPaymentResult> {
    this.checkCircuitBreaker();

    const isMockAllowed = this.mode === 'mock' && process.env.NODE_ENV !== 'production';

    if (paymentId.startsWith('pay_mock_') && !isMockAllowed) {
      throw new ForbiddenException({
        code: 'MOCK_PAYMENT_FORBIDDEN',
        message: 'Mock payment IDs are forbidden when live/test Razorpay gateway is active.',
      });
    }

    if (isMockAllowed && this.mockPayments.has(paymentId)) {
      return this.mockPayments.get(paymentId)!;
    }

    if (isMockAllowed) {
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

    try {
      const data = await this.liveApiRequest<any>(`/v1/payments/${paymentId}`, {
        method: 'GET',
      });
      return {
        paymentId: data.id,
        orderId: data.order_id,
        amountPaise: data.amount,
        currency: data.currency,
        status: data.status,
        method: data.method,
        feePaise: data.fee,
        taxPaise: data.tax,
        capturedAt: data.captured_at
          ? new Date(data.captured_at * 1000)
          : data.created_at
            ? new Date(data.created_at * 1000)
            : new Date(),
        email: data.email,
        contact: data.contact,
      };
    } catch (err: any) {
      this.recordFailure();
      this.logger.error(`Razorpay fetchPayment failed: ${err.message}`);
      throw err;
    }
  }

  async capturePayment(
    paymentId: string,
    amountPaise: number,
    currency = 'INR',
  ): Promise<GatewayPaymentResult> {
    this.checkCircuitBreaker();

    if (this.mode === 'mock' && process.env.NODE_ENV !== 'production') {
      const existing = this.mockPayments.get(paymentId);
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
      this.mockPayments.set(paymentId, updated);
      return updated;
    }

    try {
      const data = await this.liveApiRequest<any>(`/v1/payments/${paymentId}/capture`, {
        method: 'POST',
        body: JSON.stringify({ amount: amountPaise, currency }),
      });
      return {
        paymentId: data.id,
        orderId: data.order_id,
        amountPaise: data.amount,
        currency: data.currency,
        status: data.status,
        method: data.method,
        feePaise: data.fee,
        taxPaise: data.tax,
        capturedAt: data.captured_at ? new Date(data.captured_at * 1000) : new Date(),
        email: data.email,
        contact: data.contact,
      };
    } catch (err: any) {
      this.recordFailure();
      this.logger.error(`Razorpay capturePayment failed: ${err.message}`);
      throw err;
    }
  }

  async fetchOrderPayments(orderId: string): Promise<GatewayPaymentResult[]> {
    this.checkCircuitBreaker();

    if (this.mode === 'mock') {
      return Array.from(this.mockPayments.values()).filter(p => p.orderId === orderId);
    }

    try {
      const data = await this.liveApiRequest<any>(`/v1/orders/${orderId}/payments`, {
        method: 'GET',
      });
      const items: any[] = data.items || [];
      return items.map(item => ({
        paymentId: item.id,
        orderId: item.order_id,
        amountPaise: item.amount,
        currency: item.currency,
        status: item.status,
        method: item.method,
        feePaise: item.fee,
        taxPaise: item.tax,
        capturedAt: item.captured_at ? new Date(item.captured_at * 1000) : new Date(),
        email: item.email,
        contact: item.contact,
      }));
    } catch (err: any) {
      this.recordFailure();
      this.logger.error(`Razorpay fetchOrderPayments failed: ${err.message}`);
      throw err;
    }
  }

  // --- Transfers (Route) API ---

  async createTransfer(
    paymentId: string,
    params: CreateTransferParams,
  ): Promise<GatewayTransferResult> {
    this.checkCircuitBreaker();

    if (this.mode === 'mock') {
      const transferId = `trf_mock_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const feesPaise = Math.round(params.amountPaise * 0.0025);
      const taxPaise = Math.round(feesPaise * 0.18);
      const result: GatewayTransferResult = {
        transferId,
        paymentId,
        linkedAccountId: params.linkedAccountId,
        amountPaise: params.amountPaise,
        status: 'processed',
        onHold: params.onHold || false,
        feesPaise,
        taxPaise,
      };
      this.mockTransfers.set(transferId, result);
      return result;
    }

    const payload = {
      transfers: [
        {
          account: params.linkedAccountId,
          amount: params.amountPaise,
          currency: params.currency || 'INR',
          on_hold: params.onHold ? 1 : 0,
          on_hold_until: params.holdUntil
            ? Math.floor(params.holdUntil.getTime() / 1000)
            : undefined,
          notes: params.notes,
        },
      ],
    };

    try {
      const data = await this.liveApiRequest<any>(`/v1/payments/${paymentId}/transfers`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const item = data.items?.[0] || data;
      return {
        transferId: item.id,
        paymentId,
        linkedAccountId: item.recipient || params.linkedAccountId,
        amountPaise: item.amount,
        status: item.status,
        onHold: !!item.on_hold,
        feesPaise: item.fees,
        taxPaise: item.tax,
      };
    } catch (err: any) {
      this.recordFailure();
      this.logger.error(`Razorpay createTransfer failed: ${err.message}`);
      throw err;
    }
  }

  async modifyHold(
    transferId: string,
    params: ModifyHoldParams,
  ): Promise<{ success: boolean; onHold: boolean }> {
    this.checkCircuitBreaker();

    if (this.mode === 'mock') {
      const existing = this.mockTransfers.get(transferId);
      if (existing) {
        existing.onHold = params.onHold;
      }
      return { success: true, onHold: params.onHold };
    }

    const payload = {
      on_hold: params.onHold ? 1 : 0,
      on_hold_until: params.holdUntil ? Math.floor(params.holdUntil.getTime() / 1000) : null,
    };

    try {
      const data = await this.liveApiRequest<any>(`/v1/transfers/${transferId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      return { success: true, onHold: !!data.on_hold };
    } catch (err: any) {
      this.recordFailure();
      this.logger.error(`Razorpay modifyHold failed: ${err.message}`);
      throw err;
    }
  }

  async reverseTransfer(
    transferId: string,
    params: ReverseTransferParams,
  ): Promise<GatewayReversalResult> {
    this.checkCircuitBreaker();

    if (this.mode === 'mock') {
      const reversalId = `rev_mock_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      return {
        reversalId,
        transferId,
        amountPaise: params.amountPaise || 0,
        currency: 'INR',
      };
    }

    const payload = {
      amount: params.amountPaise,
      reverse_all: params.reverseAll ? 1 : 0,
      notes: params.notes,
    };

    try {
      const data = await this.liveApiRequest<any>(`/v1/transfers/${transferId}/reversals`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return {
        reversalId: data.id,
        transferId: data.transfer_id,
        amountPaise: data.amount,
        currency: data.currency,
      };
    } catch (err: any) {
      this.recordFailure();
      this.logger.error(`Razorpay reverseTransfer failed: ${err.message}`);
      throw err;
    }
  }

  // --- Refunds API ---

  async createRefund(params: CreateRefundParams): Promise<GatewayRefundResult> {
    this.checkCircuitBreaker();

    if (this.mode === 'mock') {
      const refundId = `rfnd_mock_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const result: GatewayRefundResult = {
        refundId,
        paymentId: params.paymentId,
        amountPaise: params.amountPaise,
        status: 'processed',
        speed: params.speed || 'normal',
      };
      this.mockRefunds.set(refundId, result);
      return result;
    }

    const payload = {
      amount: params.amountPaise,
      reverse_all: params.reverse_all ? 1 : 0,
      speed: params.speed,
      receipt: params.receipt,
      notes: params.notes,
    };

    try {
      const data = await this.liveApiRequest<any>(`/v1/payments/${params.paymentId}/refunds`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return {
        refundId: data.id,
        paymentId: data.payment_id,
        amountPaise: data.amount,
        status: data.status,
        speed: data.speed_processed || data.speed_requested,
        arn: data.acquirer_data?.arn,
      };
    } catch (err: any) {
      this.recordFailure();
      this.logger.error(`Razorpay createRefund failed: ${err.message}`);
      throw err;
    }
  }

  // --- Settlements API ---

  async fetchSettlements(params?: { from?: Date; to?: Date; count?: number }): Promise<any[]> {
    this.checkCircuitBreaker();

    if (this.mode === 'mock') {
      return [];
    }

    const query = new URLSearchParams();
    if (params?.from) query.set('from', Math.floor(params.from.getTime() / 1000).toString());
    if (params?.to) query.set('to', Math.floor(params.to.getTime() / 1000).toString());
    if (params?.count) query.set('count', params.count.toString());

    try {
      const data = await this.liveApiRequest<any>(`/v1/settlements?${query.toString()}`, {
        method: 'GET',
      });
      return data.items || [];
    } catch (err: any) {
      this.recordFailure();
      this.logger.error(`Razorpay fetchSettlements failed: ${err.message}`);
      throw err;
    }
  }

  // --- Testing Helpers ---

  setMockPayment(paymentId: string, payment: GatewayPaymentResult) {
    this.mockPayments.set(paymentId, payment);
  }

  setMockOrder(orderId: string, order: GatewayOrderResult) {
    this.mockOrders.set(orderId, order);
  }

  setMockTransfer(transferId: string, transfer: GatewayTransferResult) {
    this.mockTransfers.set(transferId, transfer);
  }

  clearMockData() {
    this.mockAccounts.clear();
    this.mockOrders.clear();
    this.mockPayments.clear();
    this.mockTransfers.clear();
    this.mockRefunds.clear();
    this.resetCircuitBreaker();
  }

  // --- Webhook Simulation (Mock Mode) ---

  async simulateWebhookEvent(accountId: string, eventName: string): Promise<any> {
    if (this.mode !== 'mock') {
      throw new Error('Webhook simulation only available in mock mode');
    }

    const account = Array.from(this.mockAccounts.values()).find(a => a.id === accountId);
    if (!account) {
      throw new Error(`Mock account with ID ${accountId} not found`);
    }

    let status = 'under_review';
    if (eventName === 'account.activated') {
      status = 'activated';
      account.status = RazorpayOnboardingStatus.ACTIVATED;
    } else if (eventName === 'account.needs_clarification') {
      status = 'needs_clarification';
      account.status = RazorpayOnboardingStatus.NEEDS_CLARIFICATION;
    } else if (eventName === 'account.rejected') {
      status = 'rejected';
      account.status = RazorpayOnboardingStatus.REJECTED;
    } else if (eventName === 'account.suspended') {
      status = 'suspended';
      account.status = RazorpayOnboardingStatus.SUSPENDED;
    } else if (eventName === 'account.under_review') {
      status = 'under_review';
      account.status = RazorpayOnboardingStatus.UNDER_REVIEW;
    }

    return {
      entity: 'event',
      account_id: accountId,
      event: eventName,
      contains: ['account'],
      payload: {
        account: {
          entity: {
            id: accountId,
            legal_business_name: account.legalName,
            status,
            business_type: account.businessType,
          },
        },
      },
      created_at: Math.floor(Date.now() / 1000),
    };
  }

  // --- Internal Helpers ---

  private async mockCreateOrUpdate(
    params: CreateLinkedAccountParams,
  ): Promise<LinkedAccountResult> {
    const existingId = params.existingLinkedAccountId;

    if (existingId && this.mockAccounts.has(existingId)) {
      const acc = this.mockAccounts.get(existingId)!;
      acc.legalName = params.legalName;
      acc.bankLast4 = params.bank.accountNumber.slice(-4);
      acc.panLast4 = params.pan.slice(-4);
      acc.status = RazorpayOnboardingStatus.UNDER_REVIEW;
      return {
        linkedAccountId: acc.id,
        onboardingStatus: RazorpayOnboardingStatus.UNDER_REVIEW,
      };
    }

    const mockId = `acc_${crypto.randomBytes(8).toString('hex')}`;
    this.mockAccounts.set(mockId, {
      id: mockId,
      tenantId: params.tenantId,
      legalName: params.legalName,
      businessType: params.businessType,
      status: RazorpayOnboardingStatus.UNDER_REVIEW,
      bankLast4: params.bank.accountNumber.slice(-4),
      panLast4: params.pan.slice(-4),
    });

    this.logger.log(
      `[Mock Razorpay] Created linked account ${mockId} for tenant ${params.tenantId}`,
    );

    return {
      linkedAccountId: mockId,
      onboardingStatus: RazorpayOnboardingStatus.UNDER_REVIEW,
    };
  }

  private async liveCreateOrUpdate(
    params: CreateLinkedAccountParams,
  ): Promise<LinkedAccountResult> {
    const payload = {
      type: 'route',
      reference_id: params.tenantId,
      legal_business_name: params.legalName,
      business_type: params.businessType.toLowerCase(),
      contact_name: params.stakeholder.name,
      email: params.contactEmail,
      phone: params.contactPhone,
      legal_info: {
        pan: params.pan,
        gst: params.gstin || undefined,
      },
      profile: {
        category: 'sports',
        subcategory: 'facility',
        addresses: {
          registered: {
            street1: params.address.line1 || 'Address Line 1',
            city: params.address.city,
            state: params.address.state,
            postal_code: params.address.pincode || '560001',
            country: 'IN',
          },
        },
      },
      settlement_accounts: [
        {
          method: 'bank_account',
          bank_account: {
            account_number: params.bank.accountNumber,
            ifsc_code: params.bank.ifsc,
            beneficiary_name: params.bank.beneficiaryName,
          },
        },
      ],
    };

    const data = await this.liveApiRequest<any>('/v2/accounts', {
      method: 'POST',
      headers: {
        'Idempotency-Key': `kyc_${params.tenantId}_${Date.now()}`,
      },
      body: JSON.stringify(payload),
    });

    return {
      linkedAccountId: data.id,
      onboardingStatus: RazorpayOnboardingStatus.UNDER_REVIEW,
    };
  }

  private async liveApiRequest<T>(endpoint: string, options: RequestInit): Promise<T> {
    const authHeader = 'Basic ' + Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64');
    const url = `https://api.razorpay.com${endpoint}`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: authHeader,
      ...((options.headers as Record<string, string>) || {}),
    };

    const response = await this.fetchWithRetry(url, {
      ...options,
      headers,
    });

    if (!response.ok) {
      const errorData: any = await response.json().catch(() => ({}));
      const sanitizedMsg = errorData?.error?.description || 'Gateway request failed';
      this.recordFailure();
      throw new InternalServerErrorException({
        code: 'RAZORPAY_API_ERROR',
        message: `Razorpay error: ${sanitizedMsg}`,
      });
    }

    const data = await response.json();
    this.resetCircuitBreaker();
    return data as T;
  }

  private async fetchWithRetry(url: string, options: RequestInit, retries = 2): Promise<Response> {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetch(url, {
          ...options,
          signal: options.signal || AbortSignal.timeout(15000),
        });
        if (res.status >= 500 && attempt < retries) {
          await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt) * 500));
          continue;
        }
        return res;
      } catch (err) {
        if (attempt === retries) throw err;
        await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt) * 500));
      }
    }
    throw new Error('Max retries exceeded');
  }
}
