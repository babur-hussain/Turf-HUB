import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { BusinessType, RazorpayOnboardingStatus } from '@turfhub/shared';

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

    this.logger.log(`RazorpayService initialized in '${this.mode}' mode`);
  }

  getMode(): string {
    return this.mode;
  }

  /**
   * Creates or updates a Razorpay Route linked account (v2 Composite API).
   * ZERO-PII: Full PAN and bank account number are never logged or persisted.
   */
  async createOrUpdateLinkedAccount(
    params: CreateLinkedAccountParams,
  ): Promise<LinkedAccountResult> {
    this.checkCircuitBreaker();

    if (this.mode === 'mock') {
      return this.mockCreateOrUpdate(params);
    }

    return this.liveCreateOrUpdate(params);
  }

  /**
   * Verifies Razorpay Webhook HMAC-SHA256 signature using timing-safe comparison.
   */
  verifyWebhookSignature(rawBody: string | Buffer, signature: string): boolean {
    const secret = this.webhookSecret || this.config.get<string>('RAZORPAY_WEBHOOK_SECRET');
    if (!secret || !signature) {
      return false;
    }

    try {
      const bodyString = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
      const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(bodyString)
        .digest('hex');

      return crypto.timingSafeEqual(
        Buffer.from(signature, 'utf8'),
        Buffer.from(expectedSignature, 'utf8'),
      );
    } catch (err) {
      this.logger.error(`Webhook signature verification error: ${(err as Error).message}`);
      return false;
    }
  }

  /**
   * Simulates an incoming Razorpay webhook event in mock mode.
   */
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

  // --- Mock Mode Implementation ---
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

  // --- Live/Test API Implementation ---
  private async liveCreateOrUpdate(
    params: CreateLinkedAccountParams,
  ): Promise<LinkedAccountResult> {
    const authHeader = 'Basic ' + Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64');
    const url = 'https://api.razorpay.com/v2/accounts';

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

    try {
      const response = await this.fetchWithRetry(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
          'Idempotency-Key': `kyc_${params.tenantId}_${Date.now()}`,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorData: any = await response.json().catch(() => ({}));
        // Clean error: never leak sensitive input parameters
        const sanitizedMsg = errorData?.error?.description || 'Gateway request failed';
        this.recordFailure();
        throw new InternalServerErrorException({
          code: 'RAZORPAY_ACCOUNT_CREATION_FAILED',
          message: `Razorpay Route error: ${sanitizedMsg}`,
        });
      }

      const data: any = await response.json();
      this.resetCircuitBreaker();

      return {
        linkedAccountId: data.id,
        onboardingStatus: RazorpayOnboardingStatus.UNDER_REVIEW,
      };
    } catch (err: any) {
      this.recordFailure();
      if (err instanceof InternalServerErrorException) throw err;
      throw new InternalServerErrorException({
        code: 'RAZORPAY_COMMUNICATION_ERROR',
        message: 'Could not connect to payment gateway. Please try again later.',
      });
    }
  }

  private async fetchWithRetry(url: string, options: RequestInit, retries = 2): Promise<Response> {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetch(url, options);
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

  private checkCircuitBreaker() {
    if (this.failureCount >= this.FAILURE_THRESHOLD) {
      if (Date.now() - this.lastFailureTime < this.RESET_TIMEOUT_MS) {
        throw new InternalServerErrorException({
          code: 'GATEWAY_TEMPORARILY_UNAVAILABLE',
          message: 'Payment gateway circuit breaker open. Service temporarily throttled.',
        });
      }
      this.resetCircuitBreaker();
    }
  }

  private recordFailure() {
    this.failureCount++;
    this.lastFailureTime = Date.now();
  }

  private resetCircuitBreaker() {
    this.failureCount = 0;
    this.lastFailureTime = 0;
  }
}
