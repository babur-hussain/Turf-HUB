import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  VenueApprovedEvent,
  VenuePausedEvent,
  VenueRejectedEvent,
} from '../../../common/events/venue.events';
import { NotificationService } from '../services/notification.service';
import { NotificationPriority } from '@turfhub/shared';

@Injectable()
export class VenueNotificationListener {
  constructor(private readonly notificationService: NotificationService) {}

  @OnEvent('venue.approved')
  async handleVenueApproved(event: VenueApprovedEvent) {
    await this.notificationService.dispatch({
      eventKey: 'venue.approved',
      recipientTenant: { tenantId: event.tenantId },
      templateKey: 'venue_approved',
      dedupeKey: `notif_ven_app_${event.venueId}`,
      priority: NotificationPriority.NORMAL,
      data: {
        venueId: event.venueId,
        venueName: 'Your Venue',
      },
    });
  }

  @OnEvent('venue.rejected')
  async handleVenueRejected(event: VenueRejectedEvent) {
    await this.notificationService.dispatch({
      eventKey: 'venue.rejected',
      recipientTenant: { tenantId: event.tenantId },
      templateKey: 'venue_rejected',
      dedupeKey: `notif_ven_rej_${event.venueId}`,
      priority: NotificationPriority.CRITICAL,
      data: {
        venueId: event.venueId,
        venueName: 'Your Venue',
        reason: event.reason,
      },
    });
  }

  @OnEvent('venue.paused')
  async handleVenuePaused(event: VenuePausedEvent) {
    await this.notificationService.dispatch({
      eventKey: 'venue.paused',
      recipientTenant: { tenantId: event.tenantId },
      templateKey: 'venue_rejected',
      dedupeKey: `notif_ven_pau_${event.venueId}`,
      priority: NotificationPriority.NORMAL,
      data: {
        venueId: event.venueId,
        venueName: 'Your Venue',
        reason: event.reason || 'Paused by administrator',
      },
    });
  }
}
