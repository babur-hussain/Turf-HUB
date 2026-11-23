import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NotificationService } from '../../src/modules/notifications/services/notification.service';
import {
  DeliveryStatus,
  NotificationCategory,
  NotificationChannel,
  NotificationPriority,
} from '@turfhub/shared';

describe('Notification Idempotency & Queue Invariants', () => {
  let deliveryModel: any;
  let preferenceModel: any;
  let ownerSettingsModel: any;
  let userModel: any;
  let routingService: any;
  let queueService: any;
  let consumerService: any;
  let alertService: any;
  let service: NotificationService;

  beforeEach(() => {
    const mockDeliveryInstance = {
      _id: 'del_123',
      dedupeKey: 'dedupe_order_1',
      channel: NotificationChannel.EMAIL,
      recipient: 'user@turfhub.in',
      status: DeliveryStatus.PENDING,
      save: vi.fn().mockResolvedValue(true),
    };
    deliveryModel = vi.fn().mockImplementation(() => mockDeliveryInstance);
    (deliveryModel as any).findOne = vi.fn();
    (deliveryModel as any).create = vi.fn();
    (deliveryModel as any).findById = vi.fn();
    (deliveryModel as any).updateOne = vi.fn();
    preferenceModel = {
      findOne: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(null) }),
    };
    ownerSettingsModel = { findOne: vi.fn() };
    userModel = { findById: vi.fn() };
    routingService = {
      resolveChannels: vi.fn(),
    };
    queueService = {
      isQueueLive: vi.fn().mockReturnValue(true),
      enqueue: vi.fn().mockResolvedValue('job_123'),
    };
    consumerService = {
      deliverNow: vi.fn(),
    };
    alertService = {
      emitSystemAlert: vi.fn(),
    };

    service = new NotificationService(
      deliveryModel,
      preferenceModel,
      ownerSettingsModel,
      userModel,
      routingService,
      queueService,
      consumerService,
      alertService,
    );
  });

  it('should create delivery record and enqueue job on first dispatch', async () => {
    userModel.findById.mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: '507f1f77bcf86cd799439011',
        email: 'user@turfhub.in',
        fcmTokens: ['token_1'],
      }),
    });

    routingService.resolveChannels.mockReturnValue({
      channels: [NotificationChannel.EMAIL],
      category: NotificationCategory.BOOKINGS,
      priority: NotificationPriority.CRITICAL,
      fallbackAllowed: false,
    });

    deliveryModel.findOne.mockResolvedValue(null); // not existing yet
    deliveryModel.create.mockResolvedValue({
      _id: 'del_123',
      dedupeKey: 'dedupe_order_1',
      channel: NotificationChannel.EMAIL,
      recipient: 'user@turfhub.in',
      status: DeliveryStatus.PENDING,
    });

    const result = await service.dispatch({
      eventKey: 'booking.confirmed.player',
      recipientUserId: '507f1f77bcf86cd799439011',
      templateKey: 'booking_confirmed_player',
      dedupeKey: 'dedupe_order_1',
      priority: NotificationPriority.CRITICAL,
      data: {
        bookingId: 'bk_1',
        bookingCode: 'TH-1',
        venueName: 'Arena',
        groundName: 'Pitch',
        date: '2026-11-25',
        time: '18:00',
        totalRupees: '1000',
        sport: 'Football',
      },
    });

    expect(result.deliveryIds).toContain('del_123');
    expect(queueService.enqueue).toHaveBeenCalledTimes(1);
    expect(queueService.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        deliveryId: 'del_123',
        recipient: 'user@turfhub.in',
      }),
    );
  });

  it('should be idempotent: duplicate dispatch with same dedupeKey reuses existing delivery and does not enqueue duplicate', async () => {
    userModel.findById.mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: '507f1f77bcf86cd799439011',
        email: 'user@turfhub.in',
      }),
    });

    routingService.resolveChannels.mockReturnValue({
      channels: [NotificationChannel.EMAIL],
      category: NotificationCategory.BOOKINGS,
      priority: NotificationPriority.CRITICAL,
      fallbackAllowed: false,
    });

    // Existing delivery already present in database
    deliveryModel.findOne.mockResolvedValue({
      _id: 'del_existing_123',
      dedupeKey: 'dedupe_order_1',
      channel: NotificationChannel.EMAIL,
      recipient: 'user@turfhub.in',
      status: DeliveryStatus.DELIVERED,
    });

    const result = await service.dispatch({
      eventKey: 'booking.confirmed.player',
      recipientUserId: '507f1f77bcf86cd799439011',
      templateKey: 'booking_confirmed_player',
      dedupeKey: 'dedupe_order_1',
      priority: NotificationPriority.CRITICAL,
      data: {
        bookingId: 'bk_1',
        bookingCode: 'TH-1',
        venueName: 'Arena',
        groundName: 'Pitch',
        date: '2026-11-25',
        time: '18:00',
        totalRupees: '1000',
        sport: 'Football',
      },
    });

    expect(result.deliveryIds).toContain('del_existing_123');
    // Ensure queueService.enqueue is NEVER called for duplicate!
    expect(queueService.enqueue).not.toHaveBeenCalled();
  });
});
