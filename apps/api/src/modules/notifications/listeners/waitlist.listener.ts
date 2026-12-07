import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { NotificationPriority } from '@turfhub/shared';
import { NotificationService } from '../services/notification.service';
import type { WaitlistSlotReleasedEvent } from '../../availability/services/slot-waitlist.service';

@Injectable()
export class WaitlistNotificationListener {
  constructor(private readonly notificationService: NotificationService) {}

  @OnEvent('waitlist.slot_released')
  async handleWaitlistSlotReleased(event: WaitlistSlotReleasedEvent) {
    await this.notificationService.dispatch({
      eventKey: 'waitlist.slot_released',
      recipientUserId: event.userId,
      templateKey: 'slot_waitlist_available',
      dedupeKey: `notif_waitlist_${event.slotId}_${event.userId}_${Date.now()}`,
      priority: NotificationPriority.CRITICAL,
      data: {
        venueId: event.venueId,
        venueName: event.venueName,
        groundName: event.groundName,
        slotId: event.slotId,
        date: event.date,
        time: event.time,
      },
    });
  }
}
