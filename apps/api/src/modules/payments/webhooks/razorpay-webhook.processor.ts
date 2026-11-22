import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TenantRepository } from '../../tenants/repositories/tenant.repository';
import { TenantRazorpayStatusChangedEvent } from '../../../common/events/tenant.events';
import { RazorpayOnboardingStatus } from '@turfhub/shared';

export interface WebhookEventPayload {
  entity: string;
  account_id?: string;
  event: string;
  contains: string[];
  payload: {
    account?: {
      entity: {
        id: string;
        legal_business_name?: string;
        status: string;
        created_at?: number;
      };
    };
    [key: string]: any;
  };
  created_at: number;
}

export type WebhookEventHandler = (payload: WebhookEventPayload) => Promise<void>;

@Injectable()
export class RazorpayWebhookProcessor {
  private readonly logger = new Logger(RazorpayWebhookProcessor.name);
  private readonly handlers = new Map<string, WebhookEventHandler>();

  constructor(
    private readonly tenantRepo: TenantRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {
    this.registerAccountLifecycleHandlers();
  }

  /**
   * Registers a handler for a specific Razorpay webhook event.
   * Enables payments, transfers, and refunds modules to hook in cleanly.
   */
  registerHandler(eventName: string, handler: WebhookEventHandler) {
    this.handlers.set(eventName, handler);
    this.logger.debug(`Registered webhook handler for event: ${eventName}`);
  }

  private registerAccountLifecycleHandlers() {
    const lifecycleEvents = [
      'account.under_review',
      'account.needs_clarification',
      'account.activated',
      'account.rejected',
      'account.suspended',
    ];

    for (const evt of lifecycleEvents) {
      this.registerHandler(evt, async payload => {
        await this.handleAccountLifecycleEvent(payload);
      });
    }
  }

  /**
   * Processes a verified Razorpay webhook event.
   */
  async processEvent(payload: WebhookEventPayload): Promise<void> {
    const handler = this.handlers.get(payload.event);
    if (!handler) {
      this.logger.debug(`Unhandled Razorpay webhook event '${payload.event}' ignored`);
      return;
    }

    await handler(payload);
  }

  private async handleAccountLifecycleEvent(payload: WebhookEventPayload): Promise<void> {
    const accountEntity = payload.payload.account?.entity;
    const accountId = accountEntity?.id || payload.account_id;

    if (!accountId) {
      this.logger.warn(`Account lifecycle event '${payload.event}' missing account ID in payload`);
      return;
    }

    const tenant = await this.tenantRepo.findByLinkedAccountId(accountId);
    if (!tenant) {
      this.logger.warn(`Tenant not found for Razorpay linked account ID: ${accountId}`);
      return;
    }

    const previousStatus =
      tenant.razorpay?.onboardingStatus || RazorpayOnboardingStatus.NOT_STARTED;
    let targetStatus: RazorpayOnboardingStatus;

    switch (payload.event) {
      case 'account.activated':
        targetStatus = RazorpayOnboardingStatus.ACTIVATED;
        break;
      case 'account.under_review':
        targetStatus = RazorpayOnboardingStatus.UNDER_REVIEW;
        break;
      case 'account.needs_clarification':
        targetStatus = RazorpayOnboardingStatus.NEEDS_CLARIFICATION;
        break;
      case 'account.rejected':
        targetStatus = RazorpayOnboardingStatus.REJECTED;
        break;
      case 'account.suspended':
        targetStatus = RazorpayOnboardingStatus.SUSPENDED;
        break;
      default:
        targetStatus = RazorpayOnboardingStatus.UNDER_REVIEW;
    }

    // Guard against out-of-order updates downgrading an already ACTIVATED account
    if (
      previousStatus === RazorpayOnboardingStatus.ACTIVATED &&
      (targetStatus === RazorpayOnboardingStatus.UNDER_REVIEW ||
        targetStatus === RazorpayOnboardingStatus.NEEDS_CLARIFICATION)
    ) {
      this.logger.warn(
        `Ignoring out-of-order event '${payload.event}' for already ACTIVATED account ${accountId}`,
      );
      return;
    }

    const activatedAt =
      targetStatus === RazorpayOnboardingStatus.ACTIVATED ? new Date() : undefined;
    await this.tenantRepo.updateRazorpayStatus(tenant.id, targetStatus, activatedAt);

    this.eventEmitter.emit(
      'tenant.razorpayStatusChanged',
      new TenantRazorpayStatusChangedEvent(tenant.id, accountId, previousStatus, targetStatus),
    );

    this.logger.log(
      `Tenant ${tenant.id} (${tenant.businessName}) Razorpay Route status transitioned: ${previousStatus} -> ${targetStatus}`,
    );
  }
}
