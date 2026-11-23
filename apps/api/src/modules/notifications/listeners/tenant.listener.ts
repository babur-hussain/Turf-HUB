import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  TenantApprovedEvent,
  TenantKycSubmittedEvent,
  TenantRazorpayStatusChangedEvent,
  TenantRegisteredEvent,
  TenantRejectedEvent,
  TenantSuspendedEvent,
  TenantUnsuspendedEvent,
} from '../../../common/events/tenant.events';
import { NotificationService } from '../services/notification.service';
import { NotificationPriority } from '@turfhub/shared';

@Injectable()
export class TenantNotificationListener {
  private readonly logger = new Logger(TenantNotificationListener.name);

  constructor(private readonly notificationService: NotificationService) {}

  @OnEvent('tenant.registered')
  async handleTenantRegistered(event: TenantRegisteredEvent) {
    this.logger.debug(`Tenant registered: ${event.businessName}`);
  }

  @OnEvent('tenant.kycSubmitted')
  async handleTenantKycSubmitted(event: TenantKycSubmittedEvent) {
    await this.notificationService.dispatch({
      eventKey: 'tenant.kycSubmitted',
      recipientTenant: { tenantId: event.tenantId },
      templateKey: 'tenant_kyc_submitted',
      dedupeKey: `notif_kyc_sub_${event.tenantId}`,
      priority: NotificationPriority.NORMAL,
      data: {
        tenantId: event.tenantId,
        businessName: 'Your Business',
      },
    });
  }

  @OnEvent('tenant.approved')
  async handleTenantApproved(event: TenantApprovedEvent) {
    await this.notificationService.dispatch({
      eventKey: 'tenant.approved',
      recipientTenant: { tenantId: event.tenantId },
      templateKey: 'tenant_approved',
      dedupeKey: `notif_t_app_${event.tenantId}`,
      priority: NotificationPriority.NORMAL,
      data: {
        tenantId: event.tenantId,
        businessName: 'Your Turf Business',
      },
    });
  }

  @OnEvent('tenant.rejected')
  async handleTenantRejected(event: TenantRejectedEvent) {
    await this.notificationService.dispatch({
      eventKey: 'tenant.rejected',
      recipientTenant: { tenantId: event.tenantId },
      templateKey: 'tenant_rejected',
      dedupeKey: `notif_t_rej_${event.tenantId}`,
      priority: NotificationPriority.CRITICAL,
      data: {
        tenantId: event.tenantId,
        businessName: 'Your Turf Business',
        reason: event.reason,
      },
    });
  }

  @OnEvent('tenant.suspended')
  async handleTenantSuspended(event: TenantSuspendedEvent) {
    await this.notificationService.dispatch({
      eventKey: 'tenant.suspended',
      recipientTenant: { tenantId: event.tenantId },
      templateKey: 'tenant_suspended',
      dedupeKey: `notif_t_susp_${event.tenantId}`,
      priority: NotificationPriority.CRITICAL,
      data: {
        tenantId: event.tenantId,
        businessName: 'Your Turf Business',
        reason: event.reason,
      },
    });
  }

  @OnEvent('tenant.unsuspended')
  async handleTenantUnsuspended(event: TenantUnsuspendedEvent) {
    this.logger.debug(`Tenant unsuspended: ${event.tenantId}`);
  }

  @OnEvent('tenant.razorpayStatusChanged')
  async handleRazorpayStatusChanged(event: TenantRazorpayStatusChangedEvent) {
    await this.notificationService.dispatch({
      eventKey: 'tenant.razorpayStatusChanged',
      recipientTenant: { tenantId: event.tenantId },
      templateKey: 'tenant_approved', // Or custom razorpay status template
      dedupeKey: `notif_rzp_status_${event.tenantId}_${event.newStatus}`,
      priority: NotificationPriority.NORMAL,
      data: {
        tenantId: event.tenantId,
        businessName: 'Turf Partner',
        newStatus: event.newStatus,
      },
    });
  }
}
