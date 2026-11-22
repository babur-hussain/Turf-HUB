import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

export class TenantRegisteredEvent {
  constructor(
    public readonly tenantId: string,
    public readonly ownerUserId: string,
    public readonly businessName: string,
  ) {}
}

export class TenantKycSubmittedEvent {
  constructor(
    public readonly tenantId: string,
    public readonly linkedAccountId: string,
  ) {}
}

export class TenantApprovedEvent {
  constructor(
    public readonly tenantId: string,
    public readonly adminId: string,
  ) {}
}

export class TenantRejectedEvent {
  constructor(
    public readonly tenantId: string,
    public readonly reason: string,
    public readonly adminId: string,
  ) {}
}

export class TenantSuspendedEvent {
  constructor(
    public readonly tenantId: string,
    public readonly reason: string,
    public readonly adminId: string,
  ) {}
}

export class TenantUnsuspendedEvent {
  constructor(
    public readonly tenantId: string,
    public readonly adminId: string,
  ) {}
}

export class TenantRazorpayStatusChangedEvent {
  constructor(
    public readonly tenantId: string,
    public readonly linkedAccountId: string,
    public readonly previousStatus: string,
    public readonly newStatus: string,
  ) {}
}

@Injectable()
export class NotificationStubListener {
  private readonly logger = new Logger(NotificationStubListener.name);

  @OnEvent('tenant.registered')
  handleTenantRegistered(event: TenantRegisteredEvent) {
    this.logger.log(
      `[NotificationStub] Welcome email dispatched to tenant owner ${event.ownerUserId} for ${event.businessName}`,
    );
  }

  @OnEvent('tenant.kycSubmitted')
  handleTenantKycSubmitted(event: TenantKycSubmittedEvent) {
    this.logger.log(
      `[NotificationStub] KYC submission confirmation sent for tenant ${event.tenantId} (Linked Account: ${event.linkedAccountId})`,
    );
  }

  @OnEvent('tenant.approved')
  handleTenantApproved(event: TenantApprovedEvent) {
    this.logger.log(
      `[NotificationStub] Tenant ${event.tenantId} approved by admin ${event.adminId}. Welcome live!`,
    );
  }

  @OnEvent('tenant.rejected')
  handleTenantRejected(event: TenantRejectedEvent) {
    this.logger.log(`[NotificationStub] Tenant ${event.tenantId} KYC rejected: ${event.reason}`);
  }

  @OnEvent('tenant.suspended')
  handleTenantSuspended(event: TenantSuspendedEvent) {
    this.logger.log(
      `[NotificationStub] Tenant ${event.tenantId} suspended: ${event.reason}. Pausing all venue courts.`,
    );
  }

  @OnEvent('tenant.razorpayStatusChanged')
  handleRazorpayStatusChanged(event: TenantRazorpayStatusChangedEvent) {
    this.logger.log(
      `[NotificationStub] Razorpay status transition for tenant ${event.tenantId}: ${event.previousStatus} -> ${event.newStatus}`,
    );
  }
}
