import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NotificationJobsService } from '../../src/modules/notifications/services/notification-jobs.service';
import { BookingNotificationListener } from '../../src/modules/notifications/listeners/booking.listener';
import { BookingStatus, NotificationPriority } from '@turfhub/shared';
import { Types } from 'mongoose';

describe('Notification Scheduled Jobs & Pipelines', () => {
  let bookingModel: any;
  let tenantModel: any;
  let userModel: any;
  let deliveryModel: any;
  let notificationService: any;
  let consumerService: any;
  let jobsService: NotificationJobsService;
  let bookingListener: BookingNotificationListener;

  beforeEach(() => {
    bookingModel = {
      find: vi.fn(),
      findById: vi.fn(),
      updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    tenantModel = {
      find: vi.fn(),
    };
    userModel = {
      updateMany: vi.fn().mockResolvedValue({ modifiedCount: 2 }),
    };
    deliveryModel = {
      find: vi.fn(),
    };
    notificationService = {
      dispatch: vi.fn().mockResolvedValue({ deliveryIds: ['del_1'] }),
    };
    consumerService = {
      processJob: vi.fn().mockResolvedValue(true),
    };

    jobsService = new NotificationJobsService(
      bookingModel,
      tenantModel,
      userModel,
      deliveryModel,
      notificationService,
      consumerService,
    );

    bookingListener = new BookingNotificationListener(notificationService, bookingModel);
  });

  describe('Reminders Pipeline', () => {
    it('should re-check booking status is still CONFIRMED before dispatching reminder', async () => {
      const bookingId = new Types.ObjectId().toString();
      bookingModel.findById.mockResolvedValue({
        _id: bookingId,
        bookingCode: 'TH-REM-120',
        status: 'CONFIRMED',
        startTime: new Date('2026-11-25T18:00:00.000Z'),
        venueName: 'Green Arena',
        groundName: 'Pitch A',
      });

      await bookingListener.handleBookingReminder({
        bookingId,
        bookingCode: 'TH-REM-120',
        userId: '507f1f77bcf86cd799439011',
        type: '120m',
        startTime: new Date('2026-11-25T18:00:00.000Z'),
      } as any);

      expect(notificationService.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          eventKey: 'booking.reminder.120',
          templateKey: 'booking_reminder_120',
          priority: NotificationPriority.NORMAL,
        }),
      );
    });

    it('should NOT dispatch reminder if booking is no longer CONFIRMED (e.g. CANCELLED)', async () => {
      const bookingId = new Types.ObjectId().toString();
      bookingModel.findById.mockResolvedValue({
        _id: bookingId,
        bookingCode: 'TH-REM-CANCELLED',
        status: 'CANCELLED',
      });

      await bookingListener.handleBookingReminder({
        bookingId,
        bookingCode: 'TH-REM-CANCELLED',
        userId: '507f1f77bcf86cd799439011',
        type: '120m',
        startTime: new Date('2026-11-25T18:00:00.000Z'),
      } as any);

      expect(notificationService.dispatch).not.toHaveBeenCalled();
    });
  });

  describe('Review Request Job', () => {
    it('should dispatch review request 60m post completion if booking is COMPLETED and not refunded/reviewed', async () => {
      const bookingId = new Types.ObjectId().toString();
      bookingModel.findById.mockResolvedValue({
        _id: bookingId,
        bookingCode: 'TH-DONE-1',
        status: BookingStatus.COMPLETED,
        userId: new Types.ObjectId(),
        venueName: 'Super Turf',
        hasReview: false,
        pricing: { totalPaise: 150000 },
        cancellation: null,
      });

      const res = await jobsService.runReviewRequestJob(bookingId);
      expect(res).toBe(true);
      expect(notificationService.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          eventKey: 'booking.completed.review',
          templateKey: 'booking_completed_review',
          priority: NotificationPriority.LOW,
        }),
      );
    });

    it('should skip review request if booking status is CANCELLED or refunded', async () => {
      const bookingId = new Types.ObjectId().toString();
      bookingModel.findById.mockResolvedValue({
        _id: bookingId,
        bookingCode: 'TH-CANCEL-1',
        status: BookingStatus.CANCELLED,
      });

      const res = await jobsService.runReviewRequestJob(bookingId);
      expect(res).toBe(false);
      expect(notificationService.dispatch).not.toHaveBeenCalled();
    });
  });

  describe('Daily Owner Digest Job', () => {
    it('should skip tenants with 0 bookings scheduled for today', async () => {
      tenantModel.find.mockResolvedValue([{ _id: new Types.ObjectId(), name: 'Empty Turf' }]);

      const leanMock = vi.fn().mockResolvedValue([]);
      const sortMock = vi.fn().mockReturnValue({ lean: leanMock });
      bookingModel.find.mockReturnValue({ sort: sortMock });

      const res = await jobsService.runDailyOwnerDigestJob('2026-11-25');
      expect(res.tenantsNotified).toBe(0);
      expect(notificationService.dispatch).not.toHaveBeenCalled();
    });

    it('should send digest only for tenants with at least 1 booking today', async () => {
      const tenantId = new Types.ObjectId();
      tenantModel.find.mockResolvedValue([{ _id: tenantId, name: 'Active Turf' }]);

      const leanMock = vi.fn().mockResolvedValue([
        {
          _id: new Types.ObjectId(),
          startTime: new Date('2026-11-25T10:00:00.000Z'),
        },
      ]);
      const sortMock = vi.fn().mockReturnValue({ lean: leanMock });
      bookingModel.find.mockReturnValue({ sort: sortMock });

      const res = await jobsService.runDailyOwnerDigestJob('2026-11-25');
      expect(res.tenantsNotified).toBe(1);
      expect(notificationService.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          eventKey: 'owner.dailyDigest',
          templateKey: 'owner_daily_digest',
        }),
      );
    });
  });

  describe('Housekeeping Job', () => {
    it('should prune FCM tokens older than 90 days and re-trigger stuck deliveries', async () => {
      const stuckDelivery = {
        _id: 'del_stuck_1',
        channel: 'EMAIL',
        recipient: 'test@example.com',
        templateKey: 'booking_confirmed_player',
        language: 'en',
        data: {},
        dedupeKey: 'dedupe_stuck',
        retryCount: 1,
      };

      deliveryModel.find.mockResolvedValue([stuckDelivery]);

      const res = await jobsService.runHousekeepingJob();

      expect(res.stuckDeliveriesRetried).toBe(1);
      expect(userModel.updateMany).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({
          $pull: expect.any(Object),
        }),
      );
      expect(consumerService.processJob).toHaveBeenCalledWith(
        expect.objectContaining({
          deliveryId: 'del_stuck_1',
        }),
      );
    });
  });
});
